// The studio's mixing engine. The same audio graph runs live (AudioContext, so every fader,
// EQ, mute and duck change is heard while the mix plays) and offline (OfflineAudioContext,
// for the exported MP3), so what you hear is what you export.
//
// Broadcast practice it follows (unchanged from the one-button producer):
// - Timing: music intro, the voices, a musical ending; fills the minute, never over 60 s.
// - Each line is levelled to the same loudness first, so takes recorded closer or further
//   from the mic match. Then per voice: high-pass, EQ preset, 3.5:1 compression, fader, pan.
// - Music: high-pass and a dip around 2.5 kHz to make room for speech, then ducked under
//   the voices from where they actually speak (fast duck, slow release, lift in pauses).
// - Master: glue compressor, loudness to −23 LUFS (EBU R128) or −16, peak limiter at −1 dBFS.

import type { EqPreset, MixSettings } from "@/lib/mixSettings";
import { CEILING_DB, LIMIT, RATE, builtInMusic, db, limit, measureLufs, planTiming, trimSilence, type Plan } from "./mixer";

const VOICE_REF = -20; // every line is levelled to this loudness before the mix
const FRAME = 0.05; // speaking detection window (s)
export const CURVE_RATE = 100; // music gain curve points per second

export type Prep = {
  voices: (AudioBuffer | null)[];
  lineSeconds: number[]; // length of each line before speed change (estimated when not recorded yet)
  speakers: string[];
  lineGain: number[];
  effects: (AudioBuffer | null)[];
  fxGain: number[];
  music: AudioBuffer;
  musicLufs: number;
  plan: Plan;
  starts: number[];
  speechEnd: number;
  total: number;
  over: number; // seconds over the minute (0 when it fits)
  speaking: boolean[];
  voiceLufs: number; // loudness of the processed voices
};

// Gentle noise gate (downward expander) for each recording: between words, room noise and hiss are
// turned down by up to 12 dB, so the compressor and levelling do not bring them up. Speech is untouched.
export function gate(b: AudioBuffer): AudioBuffer {
  const fs = b.sampleRate;
  const win = Math.max(1, Math.floor(fs * 0.01));
  const chans = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
  const frames = Math.ceil(b.length / win);
  const env = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let p = 0;
    const a = f * win;
    const z = Math.min(b.length, a + win);
    for (let i = a; i < z; i++) p += chans[0][i] * chans[0][i];
    env[f] = 10 * Math.log10(Math.max(p / Math.max(1, z - a), 1e-12));
  }
  const sorted = Array.from(env).sort((x, y) => x - y);
  const floor = sorted[Math.floor(sorted.length * 0.1)] ?? -90;
  const loud = sorted[Math.floor(sorted.length * 0.9)] ?? -20;
  if (loud - floor < 15) return b; // no clear gap between speech and noise: leave it alone
  const threshold = floor + Math.min(12, (loud - floor) * 0.4);
  const target = new Float32Array(frames);
  let hold = 0;
  for (let f = 0; f < frames; f++) {
    if (env[f] >= threshold) hold = 6; // keep open 60 ms after speech
    else if (hold > 0) hold--;
    const under = hold > 0 ? 0 : Math.min(12, (threshold - env[f]) * 1); // 1:2 expansion, at most -12 dB
    target[f] = Math.pow(10, -under / 20);
  }
  const out = new AudioBuffer({ length: b.length, numberOfChannels: b.numberOfChannels, sampleRate: fs });
  const att = 1 - Math.exp(-1 / (fs * 0.003));
  const rel = 1 - Math.exp(-1 / (fs * 0.12));
  for (let c = 0; c < chans.length; c++) {
    const d = chans[c];
    const o = out.getChannelData(c);
    let g = 1;
    for (let i = 0; i < b.length; i++) {
      const t = target[Math.min(frames - 1, Math.floor(i / win))];
      g += (t - g) * (t > g ? att : rel); // open fast, close slowly
      o[i] = d[i] * g;
    }
  }
  return out;
}

// ---------- preparation (decode, trim, level, place, find speech) ----------

export async function prepareMix(opts: {
  voices: (AudioBuffer | null)[];
  estSeconds: number[];
  speakers: string[];
  effects: (AudioBuffer | null)[];
  music: AudioBuffer | null;
  mood: string;
}): Promise<Prep> {
  const scratch = new OfflineAudioContext(2, RATE, RATE);
  const voices = opts.voices.map((b) => (b ? gate(trimSilence(scratch, b)) : null));
  const lineSeconds = voices.map((b, i) => b?.duration ?? opts.estSeconds[i]);
  const plan = planTiming(lineSeconds);
  const { lead, gap, rate } = plan;
  const starts: number[] = [];
  let t = lead;
  for (const d of lineSeconds) {
    starts.push(t);
    t += d / rate + gap;
  }
  const speechEnd = t - gap;
  const rawTotal = speechEnd + plan.tail;
  const over = Math.max(0, rawTotal - LIMIT);
  const total = Math.min(LIMIT, rawTotal);

  const lineGain = await Promise.all(
    voices.map(async (b) => (b ? db(Math.max(-12, Math.min(18, VOICE_REF - (await measureLufs(b))))) : 1)),
  );

  // Where someone is speaking, in 50 ms frames (recorded lines from their audio, missing lines as a block).
  const frames = Math.ceil(total / FRAME) + 1;
  const env = new Float32Array(frames);
  const missing = new Uint8Array(frames);
  voices.forEach((b, i) => {
    const s0 = starts[i];
    const s1 = s0 + lineSeconds[i] / rate;
    if (!b) {
      for (let f = Math.floor(s0 / FRAME); f < Math.min(frames, Math.ceil(s1 / FRAME)); f++) missing[f] = 1;
      return;
    }
    const d = b.getChannelData(0);
    for (let f = Math.floor(s0 / FRAME); f < Math.min(frames, Math.ceil(s1 / FRAME)); f++) {
      const a = Math.max(0, Math.floor((f * FRAME - s0) * rate * b.sampleRate));
      const z = Math.min(d.length, Math.floor(((f + 1) * FRAME - s0) * rate * b.sampleRate));
      let p = 0;
      for (let k = a; k < z; k++) p += d[k] * d[k];
      if (z > a) env[f] = Math.max(env[f], Math.sqrt(p / (z - a)) * lineGain[i]);
    }
  });
  let peak = 0;
  for (const r of env) peak = Math.max(peak, r);
  const active = Array.from(env, (r, f) => Boolean(missing[f]) || (peak > 0 && r > peak * 0.08));
  // hold: pauses shorter than 0.6 s count as speech, so the music doesn't pump between words
  const hold = Math.round(0.6 / FRAME);
  const before = new Int32Array(frames).fill(-1e9);
  const after = new Int32Array(frames).fill(1e9);
  for (let f = 0, last = -1e9; f < frames; f++) {
    if (active[f]) last = f;
    before[f] = last;
  }
  for (let f = frames - 1, next = 1e9; f >= 0; f--) {
    if (active[f]) next = f;
    after[f] = next;
  }
  const speaking = active.map((_, f) => f - before[f] <= hold && after[f] - f <= hold);

  const music = opts.music ?? (await builtInMusic(total + 1, opts.mood));
  const musicLufs = await measureLufs(music, 0, Math.min(music.duration, 20));
  const fxGain = await Promise.all(opts.effects.map(async (fx) => (fx ? db(VOICE_REF - 12 - (await measureLufs(fx))) : 0)));

  const prep: Prep = {
    voices, lineSeconds, speakers: opts.speakers, lineGain, effects: opts.effects, fxGain, music, musicLufs,
    plan, starts, speechEnd, total, over, speaking, voiceLufs: VOICE_REF,
  };
  // Measure the voices after EQ and compression once, so the music sits at the right level under them.
  if (voices.some(Boolean)) {
    const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
    const g = buildGraph(ctx, prep, voiceOnlySettings(opts.speakers), { live: false });
    g.start(0, 0);
    const v = await ctx.startRendering();
    const measured = await measureLufs(v, plan.lead, Math.max(plan.lead + 1, speechEnd));
    if (measured > -60) prep.voiceLufs = measured;
  }
  return prep;
}

function voiceOnlySettings(speakers: string[]): MixSettings {
  const voices: MixSettings["voices"] = {};
  for (const sp of speakers) voices[sp] = { gainDb: 0, mute: false, solo: false, eq: "clear", comp: true, pan: 0 };
  return {
    voices,
    music: { gainDb: 0, mute: true, solo: false, duckDb: 17, builtIn: false },
    sfx: { gainDb: 0, mute: true, solo: false },
    master: { loudness: -23 },
  };
}

// ---------- music ducking curve ----------

// Music gain over time (CURVE_RATE points a second): fade in, full intro, ducked under speech,
// lifted in pauses, full for the ending, fade out. Fast duck (60 ms), slow release (250 ms).
export function musicCurve(prep: Prep, duckDb: number): Float32Array {
  const { plan, speechEnd, total, speaking, voiceLufs, musicLufs } = prep;
  const level = (under: number) => db(voiceLufs - under - musicLufs);
  const FULL = level(3);
  const DUCKED = level(duckDb);
  const PAUSE = level(Math.max(3, duckDb - 7));
  const n = Math.max(2, Math.ceil(total * CURVE_RATE) + 1);
  const out = new Float32Array(n);
  const dt = 1 / CURVE_RATE;
  const down = 1 - Math.exp(-dt / 0.06);
  const up = 1 - Math.exp(-dt / 0.25);
  const fadeStart = Math.max(speechEnd + 0.6, total - Math.min(1.8, plan.tail * 0.6));
  let g = FULL;
  for (let k = 0; k < n; k++) {
    const t = k * dt;
    let want = FULL;
    if (t >= plan.lead - 0.35 && t <= speechEnd + 0.2) want = speaking[Math.min(speaking.length - 1, Math.floor(t / FRAME))] ? DUCKED : PAUSE;
    g += (want - g) * (want < g ? down : up);
    let v = g;
    if (t < 0.4) v *= t / 0.4;
    if (t > fadeStart) v *= Math.max(0, 1 - (t - fadeStart) / Math.max(0.05, total - fadeStart));
    out[k] = v;
  }
  return out;
}

// ---------- the audio graph ----------

const EQ: Record<EqPreset, { hpf: number; mud: number; presence: number; air: number }> = {
  clear: { hpf: 90, mud: -2, presence: 3, air: 1.5 },
  warm: { hpf: 75, mud: 0, presence: 1.5, air: 0 },
  bright: { hpf: 100, mud: -3, presence: 4.5, air: 3 },
  flat: { hpf: 60, mud: 0, presence: 0, air: 0 },
};

type VoiceStripNodes = {
  input: GainNode;
  hpf: BiquadFilterNode;
  mud: BiquadFilterNode;
  presence: BiquadFilterNode;
  air: BiquadFilterNode;
  comp: DynamicsCompressorNode;
  fader: GainNode;
  pan: StereoPannerNode;
  meter: AnalyserNode;
};

export type Graph = {
  voices: Record<string, VoiceStripNodes>;
  musicFader: GainNode;
  musicAuto: GainNode;
  musicMeter: AnalyserNode;
  sfxFader: GainNode;
  sfxMeter: AnalyserNode;
  master: GainNode;
  masterMeter: AnalyserNode;
  masterMeterR: AnalyserNode;
  start: (when: number, offset: number) => void;
  stop: () => void;
  apply: (s: MixSettings) => void;
  reduck: (s: MixSettings, now: number, position: number) => void;
};

function analyser(ctx: BaseAudioContext) {
  const a = ctx.createAnalyser();
  a.fftSize = 1024;
  return a;
}

function stripGain(s: MixSettings, key: { voice?: string; music?: boolean; sfx?: boolean }) {
  const anySolo = Object.values(s.voices).some((v) => v.solo) || s.music.solo || s.sfx.solo;
  const st = key.voice ? s.voices[key.voice] : key.music ? s.music : s.sfx;
  if (!st || st.mute || (anySolo && !st.solo)) return 0;
  return db(st.gainDb);
}

export function buildGraph(
  ctx: BaseAudioContext,
  prep: Prep,
  settings: MixSettings,
  opts: { live: boolean; previewGain?: number },
): Graph {
  const live = opts.live;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.knee.value = 8;
  glue.ratio.value = 2;
  glue.attack.value = 0.02;
  glue.release.value = 0.25;
  const master = ctx.createGain();
  master.gain.value = opts.previewGain ?? 1;
  const masterMeter = analyser(ctx);
  const masterMeterR = analyser(ctx);
  const split = ctx.createChannelSplitter(2);
  split.connect(masterMeter, 0);
  split.connect(masterMeterR, 1);
  glue.connect(master);
  if (live) {
    // a fast safety limiter for listening; the export uses the exact look-ahead limiter
    const safety = ctx.createDynamicsCompressor();
    safety.threshold.value = -1.5;
    safety.knee.value = 0;
    safety.ratio.value = 20;
    safety.attack.value = 0.001;
    safety.release.value = 0.1;
    master.connect(safety).connect(ctx.destination);
    safety.connect(split);
  } else {
    master.connect(ctx.destination);
  }

  const voices: Record<string, VoiceStripNodes> = {};
  for (const sp of [...new Set(prep.speakers)]) {
    const input = ctx.createGain();
    const hpf = ctx.createBiquadFilter();
    hpf.type = "highpass";
    hpf.Q.value = 0.7;
    const mud = ctx.createBiquadFilter();
    mud.type = "peaking";
    mud.frequency.value = 250;
    mud.Q.value = 1;
    const presence = ctx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 3200;
    presence.Q.value = 0.9;
    const air = ctx.createBiquadFilter();
    air.type = "highshelf";
    air.frequency.value = 10000;
    const comp = ctx.createDynamicsCompressor();
    comp.knee.value = 6;
    comp.attack.value = 0.005;
    comp.release.value = 0.18;
    const fader = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const meter = analyser(ctx);
    input.connect(hpf).connect(mud).connect(presence).connect(air).connect(comp).connect(fader).connect(pan).connect(glue);
    pan.connect(meter);
    voices[sp] = { input, hpf, mud, presence, air, comp, fader, pan, meter };
  }

  const sfxFader = ctx.createGain();
  const sfxMeter = analyser(ctx);
  sfxFader.connect(glue);
  sfxFader.connect(sfxMeter);

  const mhp = ctx.createBiquadFilter();
  mhp.type = "highpass";
  mhp.frequency.value = 40;
  const carve = ctx.createBiquadFilter();
  carve.type = "peaking";
  carve.frequency.value = 2500;
  carve.Q.value = 0.8;
  carve.gain.value = -4;
  const musicAuto = ctx.createGain();
  const musicFader = ctx.createGain();
  const musicMeter = analyser(ctx);
  mhp.connect(carve).connect(musicAuto).connect(musicFader).connect(glue);
  musicFader.connect(musicMeter);

  const set = (p: AudioParam, v: number) => {
    if (live) p.setTargetAtTime(v, (ctx as AudioContext).currentTime, 0.03);
    else p.value = v;
  };
  const apply = (s: MixSettings) => {
    for (const [sp, n] of Object.entries(voices)) {
      const v = s.voices[sp];
      const eq = EQ[v?.eq ?? "clear"];
      set(n.hpf.frequency, eq.hpf);
      set(n.mud.gain, eq.mud);
      set(n.presence.gain, eq.presence);
      set(n.air.gain, eq.air);
      const on = v?.comp ?? true;
      set(n.comp.threshold, on ? -22 : 0);
      set(n.comp.ratio, on ? 3.5 : 1);
      set(n.fader.gain, stripGain(s, { voice: sp }));
      set(n.pan.pan, v?.pan ?? 0);
    }
    set(musicFader.gain, stripGain(s, { music: true }));
    set(sfxFader.gain, stripGain(s, { sfx: true }));
  };
  apply(settings);

  let sources: AudioScheduledSourceNode[] = [];
  let curve = musicCurve(prep, settings.music.duckDb);

  const scheduleCurve = (when: number, position: number) => {
    const k = Math.min(curve.length - 2, Math.max(0, Math.floor(position * CURVE_RATE)));
    const slice = curve.slice(k);
    musicAuto.gain.cancelScheduledValues(when);
    musicAuto.gain.setValueAtTime(slice[0], when);
    if (slice.length >= 2) musicAuto.gain.setValueCurveAtTime(slice, when + 0.001, slice.length / CURVE_RATE);
  };

  const start = (when: number, offset: number) => {
    const { rate } = prep.plan;
    const end = prep.total;
    prep.voices.forEach((b, i) => {
      if (!b) return;
      const s0 = prep.starts[i];
      const s1 = s0 + b.duration / rate;
      if (s1 <= offset) return;
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = prep.lineGain[i];
      src.connect(g).connect(voices[prep.speakers[i]].input);
      src.start(when + Math.max(0, s0 - offset), Math.max(0, offset - s0) * rate);
      sources.push(src);
    });
    prep.effects.forEach((fx, i) => {
      if (!fx || i >= prep.starts.length) return;
      const s0 = Math.max(0, prep.starts[i] - 0.3);
      if (s0 + fx.duration <= offset) return;
      const src = ctx.createBufferSource();
      src.buffer = fx;
      const g = ctx.createGain();
      g.gain.value = prep.fxGain[i];
      src.connect(g).connect(sfxFader);
      src.start(when + Math.max(0, s0 - offset), Math.max(0, offset - s0));
      sources.push(src);
    });
    const m = ctx.createBufferSource();
    m.buffer = prep.music;
    m.loop = prep.music.duration < end;
    m.connect(mhp);
    m.start(when, m.loop ? offset % prep.music.duration : Math.min(offset, prep.music.duration - 0.01));
    m.stop(when + Math.max(0.01, end - offset));
    sources.push(m);
    scheduleCurve(when, offset);
  };

  const stop = () => {
    master.disconnect();
    for (const s of sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      s.disconnect();
    }
    sources = [];
  };

  const reduck = (s: MixSettings, now: number, position: number) => {
    curve = musicCurve(prep, s.music.duckDb);
    scheduleCurve(now, position);
  };

  return { voices, musicFader, musicAuto, musicMeter, sfxFader, sfxMeter, master, masterMeter, masterMeterR, start, stop, apply, reduck };
}

// ---------- offline render (export and loudness analysis) ----------

export async function renderMix(
  prep: Prep,
  settings: MixSettings,
  opts: { measureOnly?: boolean } = {},
): Promise<{ buffer: AudioBuffer; lufs: number; rawLufs: number; peakDb: number }> {
  const ctx = new OfflineAudioContext(2, Math.ceil(prep.total * RATE), RATE);
  const g = buildGraph(ctx, prep, settings, { live: false });
  g.start(0, 0);
  const out = await ctx.startRendering();
  const rawLufs = await measureLufs(out);
  const gain = rawLufs > -70 ? db(settings.master.loudness - rawLufs) : 1;
  if (opts.measureOnly) {
    // quick readout: the export normalises to the target and limits peaks to -1 dBFS
    let peak = 0;
    for (let c = 0; c < out.numberOfChannels; c++) {
      const d = out.getChannelData(c);
      for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    }
    return { buffer: out, lufs: settings.master.loudness, rawLufs, peakDb: Math.min(CEILING_DB, 20 * Math.log10(Math.max(peak * gain, 1e-6))) };
  }
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= gain;
  }
  limit(out, db(CEILING_DB));
  let peak = 0;
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  }
  return { buffer: out, lufs: await measureLufs(out), rawLufs, peakDb: 20 * Math.log10(Math.max(peak, 1e-6)) };
}

// Peak level of an analyser in dBFS (for the meters).
export function meterDb(a: AnalyserNode, buf: Float32Array<ArrayBuffer>) {
  a.getFloatTimeDomainData(buf);
  let p = 0;
  for (let i = 0; i < buf.length; i++) p = Math.max(p, Math.abs(buf[i]));
  return 20 * Math.log10(Math.max(p, 1e-5));
}
