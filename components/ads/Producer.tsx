"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { produceEffectsAndMusic, productionManifest, produceVoices } from "@/app/(app)/ads/actions";

const RATE = 44100;
const LIMIT = 60;
const MUSIC_FULL = 0.9;
const MUSIC_UNDER = 0.16; // music level under the voices
const SFX_LEVEL = 0.45;
const MAX_SPEEDUP = 1.08; // beyond this the voices start to sound unnatural

// One button: make the voices, effects and music, mix them to 60 seconds or less, and save the MP3.
export function Producer({ scriptId, hasMix }: { scriptId: string; hasMix: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setStatus("1 of 4 · Recording the voices…");
      const v = await produceVoices(scriptId);
      if (!v.ok) throw new Error(v.error);
      setStatus("2 of 4 · Making the sound effects and music…");
      const e = await produceEffectsAndMusic(scriptId);
      if (!e.ok) throw new Error(e.error);
      setStatus("3 of 4 · Mixing…");
      const m = await productionManifest(scriptId);
      const { blob, seconds } = await mix(m.lines, m.sfx, m.music, m.mood);
      setStatus("4 of 4 · Saving…");
      const res = await fetch(`/api/ads/audio/${scriptId}`, {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "x-duration-ms": String(Math.round(seconds * 1000)) },
        body: blob,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Saving failed (${res.status})`);
      setStatus(`Done: ${seconds.toFixed(1)} seconds, ready for air.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus(null);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn px-6 py-3 text-base" onClick={run} disabled={busy}>
        {busy ? "Producing…" : hasMix ? "Produce the ad again" : "Produce the 1-minute ad"}
      </button>
      {status && <p className="text-sm text-slate-600">{status}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

// Cut the quiet at the start and end of a line (recordings usually have some), keeping a short breath.
function trimSilence(ctx: BaseAudioContext, b: AudioBuffer): AudioBuffer {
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

// Built-in music bed, used when no music track was made or uploaded, so every ad has music.
// A warm four-chord loop with a soft beat, made in the browser (free, no licence needed).
async function builtInMusic(seconds: number, mood: string): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const bpm = { upbeat: 112, festive: 120, dramatic: 84, calm: 76, traditional: 100, warm: 92 }[mood] ?? 96;
  const beat = 60 / bpm;
  const bar = beat * 4;
  // C – G – Am – F (minor feel for dramatic)
  const chords = mood === "dramatic" ? [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]] : [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1800;
  lp.connect(master).connect(ctx.destination);
  for (let t = 0, i = 0; t < seconds; t += bar, i++) {
    const chord = chords[i % chords.length];
    for (const n of [...chord, chord[0] + 12]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(n + 12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.25);
      g.gain.setValueAtTime(0.09, t + bar - 0.3);
      g.gain.linearRampToValueAtTime(0, t + bar);
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(t + bar + 0.05);
    }
    // bass on each beat 1 and 3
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
  // soft kick on every beat and a light shaker in between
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
    sg.gain.value = 0.12;
    sh.connect(hp).connect(sg).connect(master);
    sh.start(t + beat / 2);
  }
  return ctx.startRendering();
}

async function mix(lineUrls: string[], sfxUrls: (string | null)[], musicUrl: string | null, mood: string) {
  const decoder = new OfflineAudioContext(2, RATE, RATE);
  const load = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
    return decoder.decodeAudioData(await res.arrayBuffer());
  };
  const voices = (await Promise.all(lineUrls.map(load))).map((b) => trimSilence(decoder, b));
  const effects = await Promise.all(sfxUrls.map((u) => (u ? load(u) : Promise.resolve(null))));
  const music = musicUrl ? await load(musicUrl) : await builtInMusic(LIMIT, mood);

  // Everything (music in, voices, music out) must fit in 60 seconds. Tighten step by step:
  // shorter pauses, shorter music in/out, then a slightly faster read.
  const speech = voices.reduce((s, b) => s + b.duration, 0);
  const gaps = Math.max(0, voices.length - 1);
  const plans = [
    { gap: 0.35, lead: 1.5, tail: 1.5 },
    { gap: 0.2, lead: 1.0, tail: 1.2 },
    { gap: 0.12, lead: 0.6, tail: 0.8 },
  ];
  let plan = plans[plans.length - 1];
  let rate = 1;
  const len = (p: { gap: number; lead: number; tail: number }, r: number) => p.lead + speech / r + p.gap * gaps + p.tail;
  const fits = plans.find((p) => len(p, 1) <= LIMIT);
  if (fits) plan = fits;
  else rate = Math.min(MAX_SPEEDUP, speech / (LIMIT - 0.05 - plan.lead - plan.tail - plan.gap * gaps));
  const total = Math.min(LIMIT, len(plan, rate));
  if (len(plan, rate) > LIMIT + 0.01) {
    const over = len(plan, rate) - LIMIT;
    throw new Error(
      `The voices are ${over.toFixed(1)} seconds too long for a 1-minute spot with music. Shorten the script by about ${Math.ceil(over * 2) + 2} words (or record the lines a little faster), save, and produce again.`,
    );
  }
  const { gap, lead, tail } = plan;

  const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
  let t = lead;
  voices.forEach((b, i) => {
    const fx = effects[i];
    if (fx) {
      const src = ctx.createBufferSource();
      src.buffer = fx;
      const g = ctx.createGain();
      g.gain.setValueAtTime(SFX_LEVEL, 0);
      src.connect(g).connect(ctx.destination);
      src.start(Math.max(0, t - 0.3));
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    src.connect(ctx.destination);
    src.start(t);
    t += b.duration / rate + gap;
  });
  if (music) {
    const speechEnd = total - tail;
    const src = ctx.createBufferSource();
    src.buffer = music;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(MUSIC_FULL, 0.3);
    g.gain.setValueAtTime(MUSIC_FULL, Math.max(0.3, lead - 0.4));
    g.gain.linearRampToValueAtTime(MUSIC_UNDER, lead);
    g.gain.setValueAtTime(MUSIC_UNDER, speechEnd);
    g.gain.linearRampToValueAtTime(MUSIC_FULL, Math.min(total - 0.5, speechEnd + 0.4));
    g.gain.linearRampToValueAtTime(0, total);
    src.connect(g).connect(ctx.destination);
    src.start(0);
  }
  const out = await ctx.startRendering();
  return { blob: await encodeMp3(out), seconds: total };
}

async function encodeMp3(buf: AudioBuffer): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const left = buf.getChannelData(0);
  const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left;
  let peak = 0;
  for (let i = 0; i < left.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  const gain = peak > 0 ? Math.min(4, 0.89 / peak) : 1; // normalise to about -1 dB
  const toInt = (ch: Float32Array) => {
    const out = new Int16Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(ch[i] * gain * 32767)));
    return out;
  };
  const l = toInt(left);
  const r = toInt(right);
  const enc = new Mp3Encoder(2, RATE, 128);
  const parts: BlobPart[] = [];
  for (let i = 0; i < l.length; i += 1152) {
    const chunk = enc.encodeBuffer(l.subarray(i, i + 1152), r.subarray(i, i + 1152));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}
