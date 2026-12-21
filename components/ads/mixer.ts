// Radio-ad mixing engine, run in the browser (free, no server time).
//
// It follows standard broadcast practice for a voice-over-music spot:
// 1. Timing: music intro (about 2 s), the voices, a musical ending (about 3 s); the whole spot
//    fills the minute but never goes over 60 s. Silence at the ends of each line is trimmed.
// 2. Voice chain: high-pass at 90 Hz (removes rumble and handling noise), a small cut around
//    250 Hz (muddiness), a presence lift around 3.2 kHz (intelligibility), a gentle air shelf,
//    then a 3.5:1 compressor so every word sits at an even level.
// 3. Music chain: high-pass at 40 Hz and a dip around 2.5 kHz, which carves room for the voice
//    in the range the ear uses most for speech.
// 4. Ducking: the music follows the voices automatically (sidechain style): full level for the
//    intro and ending, about 16–18 dB under the voice while anyone speaks, and slightly up in
//    longer pauses. Levels are set from the measured loudness of the voice and the music, not
//    fixed numbers, so any track or recording sits right.
// 5. Master: a light glue compressor, then loudness normalisation measured in LUFS
//    (ITU-R BS.1770 K-weighting with gating) to the chosen target, and a peak limiter so
//    nothing goes above -1 dBFS.
// 6. Export: 48 kHz stereo MP3 at 192 kbps (broadcast sample rate).

export const RATE = 48000;
export const LIMIT = 60;
const TARGET_TOTAL = 59.5; // aim just under the minute
const MAX_SPEEDUP = 1.08; // beyond this the voices start to sound unnatural
const CEILING_DB = -1; // peak ceiling

export type LoudnessTarget = -23 | -16;
export const LOUDNESS_LABEL: Record<LoudnessTarget, string> = {
  [-23]: "Radio station (EBU R128, −23 LUFS)",
  [-16]: "Phone, WhatsApp and online (−16 LUFS)",
};

const db = (x: number) => Math.pow(10, x / 20);

// ---------- helpers ----------

// Cut the quiet at the start and end of a line (recordings usually have some), keeping a short breath.
export function trimSilence(ctx: BaseAudioContext, b: AudioBuffer): AudioBuffer {
  const data = b.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const threshold = Math.max(0.01, peak * 0.06);
  const win = Math.floor(b.sampleRate * 0.02);
  const loud = (i: number) => {
    let m = 0;
    for (let j = i; j < Math.min(data.length, i + win); j++) m = Math.max(m, Math.abs(data[j]));
    return m > threshold;
  };
  let start = 0;
  while (start < data.length && !loud(start)) start += win;
  let end = data.length - win;
  while (end > start && !loud(end)) end -= win;
  const pad = Math.floor(b.sampleRate * 0.08);
  start = Math.max(0, start - pad);
  end = Math.min(data.length, end + win + pad);
  if (end - start < b.sampleRate * 0.2 || (start === 0 && end === data.length)) return b;
  const out = ctx.createBuffer(b.numberOfChannels, end - start, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(start, end), c);
  return out;
}

// Integrated loudness in LUFS (ITU-R BS.1770-4: K-weighting, 400 ms blocks, absolute and relative gates).
export async function measureLufs(buf: AudioBuffer, from = 0, to = buf.duration): Promise<number> {
  const len = Math.max(1, Math.ceil((to - from) * buf.sampleRate));
  const ctx = new OfflineAudioContext(buf.numberOfChannels, len, buf.sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  // ITU-R BS.1770 K-weighting: the exact 48 kHz filter coefficients (pre-filter, then RLB high-pass).
  const pre = ctx.createIIRFilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]);
  const rlb = ctx.createIIRFilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
  src.connect(pre).connect(rlb).connect(ctx.destination);
  src.start(0, from);
  const k = await ctx.startRendering();
  const block = Math.floor(0.4 * k.sampleRate);
  const hop = Math.floor(0.1 * k.sampleRate);
  const powers: number[] = [];
  for (let s = 0; s + block <= k.length; s += hop) {
    let sum = 0;
    for (let c = 0; c < k.numberOfChannels; c++) {
      const d = k.getChannelData(c);
      let p = 0;
      for (let i = s; i < s + block; i++) p += d[i] * d[i];
      sum += p / block;
    }
    powers.push(sum);
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const abs = powers.filter((p) => lufs(p) > -70);
  if (!abs.length) return -70;
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const rel = lufs(mean(abs)) - 10;
  const gated = abs.filter((p) => lufs(p) > rel);
  return lufs(mean(gated.length ? gated : abs));
}

// Look-ahead peak limiter: smooth gain reduction so no sample exceeds the ceiling.
function limit(buf: AudioBuffer, ceiling: number) {
  const n = buf.length;
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (const d of chans) m = Math.max(m, Math.abs(d[i]));
    need[i] = m > ceiling ? ceiling / m : 1;
  }
  const look = Math.floor(buf.sampleRate * 0.005);
  const release = Math.exp(-1 / (buf.sampleRate * 0.08));
  // minimum over the look-ahead window, then attack instantly / release smoothly
  const gain = new Float32Array(n);
  let g = 1;
  for (let i = n - 1; i >= 0; i--) {
    let m = need[i];
    for (let j = i; j < Math.min(n, i + look); j++) if (need[j] < m) m = need[j];
    gain[i] = m;
  }
  for (let i = 0; i < n; i++) {
    g = gain[i] < g ? gain[i] : gain[i] - (gain[i] - g) * release;
    for (const d of chans) d[i] *= g;
  }
}

// Built-in music bed, used when no track was made or uploaded, so every ad has music.
// A four-chord loop with bass and a soft beat, made in the browser (free, no licence needed).
export async function builtInMusic(seconds: number, mood: string): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const bpm = ({ upbeat: 112, festive: 120, dramatic: 84, calm: 76, traditional: 100, warm: 92 } as Record<string, number>)[mood] ?? 96;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const chords = mood === "dramatic" || mood === "calm"
    ? [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]]
    : [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2200;
  const panL = ctx.createStereoPanner();
  panL.pan.value = -0.4;
  const panR = ctx.createStereoPanner();
  panR.pan.value = 0.4;
  lp.connect(master);
  for (let t = 0, i = 0; t < seconds; t += bar, i++) {
    const chord = chords[i % chords.length];
    [...chord, chord[0] + 12].forEach((n, v) => {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(n + 12);
      o.detune.value = v % 2 ? 6 : -6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.3);
      g.gain.setValueAtTime(0.08, t + bar - 0.3);
      g.gain.linearRampToValueAtTime(0, t + bar);
      o.connect(g).connect(v % 2 ? panL : panR).connect(lp);
      o.start(t);
      o.stop(t + bar + 0.05);
    });
    for (const k of [0, 2]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(chord[0] - 12);
      const g = ctx.createGain();
      const s0 = t + k * beat;
      g.gain.setValueAtTime(0.25, s0);
      g.gain.exponentialRampToValueAtTime(0.001, s0 + beat * 1.8);
      o.connect(g).connect(master);
      o.start(s0);
      o.stop(s0 + beat * 2);
    }
  }
  const noise = ctx.createBuffer(1, Math.floor(RATE * 0.05), RATE);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
  for (let t = 0; t < seconds; t += beat) {
    const k = ctx.createOscillator();
    k.frequency.setValueAtTime(110, t);
    k.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(0.35, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    k.connect(kg).connect(master);
    k.start(t);
    k.stop(t + 0.2);
    const sh = ctx.createBufferSource();
    sh.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6000;
    const sg = ctx.createGain();
    sg.gain.value = 0.1;
    sh.connect(hp).connect(sg).connect(master);
    sh.start(t + beat / 2);
  }
  return ctx.startRendering();
}

// ---------- timing ----------

export type Plan = { lead: number; gap: number; tail: number; rate: number; total: number };

// Fit the voices into the minute: tighten when long, let the music breathe when short.
export function planTiming(lineSeconds: number[]): Plan {
  const speech = lineSeconds.reduce((a, b) => a + b, 0);
  const gaps = Math.max(0, lineSeconds.length - 1);
  const total = (p: Omit<Plan, "total">) => p.lead + speech / p.rate + p.gap * gaps + p.tail;
  let p = { lead: 2, gap: 0.35, tail: 3, rate: 1 };
  if (total(p) > TARGET_TOTAL) {
    for (const t of [{ lead: 1.5, gap: 0.25, tail: 2.2 }, { lead: 1, gap: 0.15, tail: 1.5 }]) {
      p = { ...t, rate: 1 };
      if (total(p) <= TARGET_TOTAL) break;
    }
    if (total(p) > TARGET_TOTAL) {
      p.rate = Math.min(MAX_SPEEDUP, speech / (TARGET_TOTAL - p.lead - p.tail - p.gap * gaps));
    }
  } else {
    // Short: spread the spare time over longer pauses, a longer intro and a fuller ending.
    let spare = TARGET_TOTAL - total(p);
    const addGap = Math.min(spare * 0.4, (0.7 - p.gap) * gaps);
    p.gap += gaps ? addGap / gaps : 0;
    spare -= addGap;
    const addLead = Math.min(spare * 0.35, 2);
    p.lead += addLead;
    spare -= addLead;
    p.tail += Math.min(spare, 7);
  }
  return { ...p, total: Math.min(LIMIT, total(p)) };
}

export function overBy(lineSeconds: number[]) {
  const p = planTiming(lineSeconds);
  const speech = lineSeconds.reduce((a, b) => a + b, 0);
  return p.lead + speech / p.rate + p.gap * Math.max(0, lineSeconds.length - 1) + p.tail - LIMIT;
}

// ---------- the mix ----------

export async function mixAd(opts: {
  voices: AudioBuffer[];
  effects: (AudioBuffer | null)[];
  music: AudioBuffer | null;
  mood: string;
  loudness: LoudnessTarget;
}): Promise<{ buffer: AudioBuffer; seconds: number; lufs: number; plan: Plan }> {
  const scratch = new OfflineAudioContext(2, RATE, RATE);
  const voices = opts.voices.map((b) => trimSilence(scratch, b));
  const over = overBy(voices.map((b) => b.duration));
  if (over > 0.01) {
    throw new Error(
      `The voices are ${over.toFixed(1)} seconds too long for a 1-minute spot with music. Shorten the script by about ${Math.ceil(over * 2.2) + 2} words (or record the lines a little faster), save, and produce again.`,
    );
  }
  const plan = planTiming(voices.map((b) => b.duration));
  const { lead, gap, tail, rate, total } = plan;
  const frames = Math.ceil(total * RATE);

  // 1. Voice bus: place the lines, then EQ and compress.
  const starts: number[] = [];
  let t = lead;
  for (const b of voices) {
    starts.push(t);
    t += b.duration / rate + gap;
  }
  const speechEnd = t - gap;
  const vctx = new OfflineAudioContext(2, frames, RATE);
  const hpf = vctx.createBiquadFilter();
  hpf.type = "highpass";
  hpf.frequency.value = 90;
  hpf.Q.value = 0.7;
  const mud = vctx.createBiquadFilter();
  mud.type = "peaking";
  mud.frequency.value = 250;
  mud.Q.value = 1;
  mud.gain.value = -2;
  const presence = vctx.createBiquadFilter();
  presence.type = "peaking";
  presence.frequency.value = 3200;
  presence.Q.value = 0.9;
  presence.gain.value = 3;
  const air = vctx.createBiquadFilter();
  air.type = "highshelf";
  air.frequency.value = 10000;
  air.gain.value = 1.5;
  const comp = vctx.createDynamicsCompressor();
  comp.threshold.value = -22;
  comp.knee.value = 6;
  comp.ratio.value = 3.5;
  comp.attack.value = 0.005;
  comp.release.value = 0.18;
  hpf.connect(mud).connect(presence).connect(air).connect(comp).connect(vctx.destination);
  voices.forEach((b, i) => {
    const s = vctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    s.connect(hpf);
    s.start(starts[i]);
  });
  const voiceBus = await vctx.startRendering();

  // 2. Where the voices are speaking (50 ms windows), for the ducking.
  const win = Math.floor(RATE * 0.05);
  const vd = voiceBus.getChannelData(0);
  const env: number[] = [];
  let vpeak = 0;
  for (let s = 0; s < vd.length; s += win) {
    let p = 0;
    for (let i = s; i < Math.min(vd.length, s + win); i++) p += vd[i] * vd[i];
    const r = Math.sqrt(p / win);
    env.push(r);
    vpeak = Math.max(vpeak, r);
  }
  const active = env.map((r) => r > vpeak * 0.08);
  // hold: treat pauses shorter than 0.6 s as still speaking, so the music doesn't pump between words
  const hold = Math.round(0.6 / 0.05);
  const speaking = active.map((_, i) => active.slice(Math.max(0, i - hold), i + 1).some(Boolean) && active.slice(i, i + hold + 1).some(Boolean));

  // 3. Music level from measured loudness: full = 3 dB under the voice, ducked = 17 dB under, pause = 10 dB under.
  const music = opts.music ?? (await builtInMusic(total + 1, opts.mood));
  const voiceLufs = await measureLufs(voiceBus, lead, speechEnd);
  const musicLufs = await measureLufs(music, 0, Math.min(music.duration, 20));
  const toLevel = (dbUnderVoice: number) => db(voiceLufs - dbUnderVoice - musicLufs);
  const FULL = toLevel(3);
  const DUCKED = toLevel(17);
  const PAUSE = toLevel(10);

  const ctx = new OfflineAudioContext(2, frames, RATE);
  const vsrc = ctx.createBufferSource();
  vsrc.buffer = voiceBus;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.knee.value = 8;
  glue.ratio.value = 2;
  glue.attack.value = 0.02;
  glue.release.value = 0.25;
  glue.connect(ctx.destination);
  vsrc.connect(glue);
  vsrc.start(0);

  for (let i = 0; i < opts.effects.length && i < starts.length; i++) {
    const fx = opts.effects[i];
    if (!fx) continue;
    const s = ctx.createBufferSource();
    s.buffer = fx;
    const g = ctx.createGain();
    g.gain.value = db(voiceLufs - 12 - (await measureLufs(fx))); // sound effects 12 dB under the voice
    s.connect(g).connect(glue);
    s.start(Math.max(0, starts[i] - 0.3));
  }

  const msrc = ctx.createBufferSource();
  msrc.buffer = music;
  msrc.loop = music.duration < total;
  const mhp = ctx.createBiquadFilter();
  mhp.type = "highpass";
  mhp.frequency.value = 40;
  const carve = ctx.createBiquadFilter();
  carve.type = "peaking";
  carve.frequency.value = 2500;
  carve.Q.value = 0.8;
  carve.gain.value = -4;
  const mg = ctx.createGain();
  msrc.connect(mhp).connect(carve).connect(mg).connect(glue);
  // automation: fade in, full intro, duck under speech, lift in long pauses, swell for the ending, fade out
  const g = mg.gain;
  g.setValueAtTime(0, 0);
  g.linearRampToValueAtTime(FULL, 0.4);
  let level = FULL;
  for (let i = 0; i < speaking.length; i++) {
    const at = i * 0.05;
    if (at < lead - 0.35 || at > speechEnd + 0.2) continue;
    const want = speaking[i] ? DUCKED : PAUSE;
    if (want !== level) {
      g.setTargetAtTime(want, at, want < level ? 0.06 : 0.25); // fast duck, slow release
      level = want;
    }
  }
  g.setTargetAtTime(FULL, speechEnd + 0.15, 0.2);
  const fadeStart = Math.max(speechEnd + 0.6, total - Math.min(1.8, tail * 0.6));
  g.setValueAtTime(FULL, fadeStart);
  g.linearRampToValueAtTime(0, total);
  msrc.start(0);

  const out = await ctx.startRendering();

  // 4. Loudness to target, then the peak ceiling.
  const measured = await measureLufs(out);
  const gain = db(opts.loudness - measured);
  for (let c = 0; c < out.numberOfChannels; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= gain;
  }
  limit(out, db(CEILING_DB));
  const lufs = await measureLufs(out);
  return { buffer: out, seconds: total, lufs, plan };
}

export async function encodeMp3(buf: AudioBuffer): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const left = buf.getChannelData(0);
  const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left;
  const toInt = (ch: Float32Array) => {
    const out = new Int16Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(ch[i] * 32767)));
    return out;
  };
  const l = toInt(left);
  const r = toInt(right);
  const enc = new Mp3Encoder(2, buf.sampleRate, 192);
  const parts: BlobPart[] = [];
  for (let i = 0; i < l.length; i += 1152) {
    const chunk = enc.encodeBuffer(l.subarray(i, i + 1152), r.subarray(i, i + 1152));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}
