"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { produceEffectsAndMusic, productionManifest, produceVoices } from "@/app/(app)/ads/actions";

const RATE = 44100;
const LIMIT = 60;
const MUSIC_FULL = 0.7;
const MUSIC_UNDER = 0.12; // music level under the voices
const SFX_LEVEL = 0.45;
const MAX_SPEEDUP = 1.05; // beyond this the voices start to sound unnatural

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
      const { blob, seconds } = await mix(m.lines, m.sfx, m.music);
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

async function mix(lineUrls: string[], sfxUrls: (string | null)[], musicUrl: string | null) {
  const decoder = new OfflineAudioContext(2, RATE, RATE);
  const load = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
    return decoder.decodeAudioData(await res.arrayBuffer());
  };
  const voices = await Promise.all(lineUrls.map(load));
  const effects = await Promise.all(sfxUrls.map((u) => (u ? load(u) : Promise.resolve(null))));
  const music = musicUrl ? await load(musicUrl) : null;

  // Fit to 60 s: first tighten the pauses and music in/out, then speed the voices up slightly.
  const speech = voices.reduce((s, b) => s + b.duration, 0);
  let gap = 0.35, lead = music ? 1.5 : 0.3, tail = music ? 1.5 : 0.3, rate = 1;
  const len = () => lead + speech / rate + gap * Math.max(0, voices.length - 1) + tail;
  if (len() > LIMIT) { gap = 0.15; lead = music ? 0.8 : 0.2; tail = music ? 1 : 0.2; }
  if (len() > LIMIT) rate = Math.min(MAX_SPEEDUP, speech / (LIMIT - 0.2 - lead - tail - gap * Math.max(0, voices.length - 1)));
  const total = len();
  if (total > LIMIT) {
    throw new Error(`The voices run ${(total - LIMIT).toFixed(1)} seconds over 1 minute. Shorten or remove a line in the script, save, and produce again.`);
  }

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
