"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const RATE = 44100;
const LIMIT = 60;
const GAP = 0.35; // pause between lines
const MUSIC_FULL = 0.7;
const MUSIC_UNDER = 0.12; // music level under the voices

type Props = { lineUrls: string[]; musicUrl: string | null; saveUrl: string };

export function Mixer({ lineUrls, musicUrl, saveUrl }: Props) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "mixing" | "ready" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const mp3 = useRef<Blob | null>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function mix() {
    setError(null);
    setState("mixing");
    try {
      const decoder = new OfflineAudioContext(2, RATE, RATE);
      const load = async (url: string) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
        return decoder.decodeAudioData(await res.arrayBuffer());
      };
      const voices = await Promise.all(lineUrls.map(load));
      const music = musicUrl ? await load(musicUrl) : null;

      const lead = music ? 1.5 : 0.3;
      const tail = music ? 1.5 : 0.3;
      const speech = voices.reduce((s, b) => s + b.duration, 0) + GAP * Math.max(0, voices.length - 1);
      const total = lead + speech + tail;
      setSeconds(total);

      const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
      let t = lead;
      for (const b of voices) {
        const src = ctx.createBufferSource();
        src.buffer = b;
        src.connect(ctx.destination);
        src.start(t);
        t += b.duration + GAP;
      }
      if (music) {
        const src = ctx.createBufferSource();
        src.buffer = music;
        src.loop = true;
        const g = ctx.createGain();
        const speechEnd = lead + speech;
        g.gain.setValueAtTime(0, 0);
        g.gain.linearRampToValueAtTime(MUSIC_FULL, 0.3);
        g.gain.setValueAtTime(MUSIC_FULL, Math.max(0.3, lead - 0.4));
        g.gain.linearRampToValueAtTime(MUSIC_UNDER, lead);
        g.gain.setValueAtTime(MUSIC_UNDER, speechEnd);
        g.gain.linearRampToValueAtTime(MUSIC_FULL, speechEnd + 0.4);
        g.gain.setValueAtTime(MUSIC_FULL, Math.max(speechEnd + 0.4, total - 0.8));
        g.gain.linearRampToValueAtTime(0, total);
        src.connect(g).connect(ctx.destination);
        src.start(0);
      }
      const out = await ctx.startRendering();
      mp3.current = await encodeMp3(out);
      if (preview) URL.revokeObjectURL(preview);
      setPreview(URL.createObjectURL(mp3.current));
      setState("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("idle");
    }
  }

  async function save() {
    if (!mp3.current || seconds === null) return;
    setState("saving");
    setError(null);
    const res = await fetch(saveUrl, {
      method: "POST",
      headers: { "Content-Type": "audio/mpeg", "x-duration-ms": String(Math.round(seconds * 1000)) },
      body: mp3.current,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? `Saving failed (${res.status})`);
      setState("ready");
      return;
    }
    setState("idle");
    setPreview(null);
    router.refresh();
  }

  const over = seconds !== null && seconds > LIMIT;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn" onClick={mix} disabled={state === "mixing" || state === "saving"}>
          {state === "mixing" ? "Mixing…" : preview ? "Mix again" : "Mix the spot"}
        </button>
        {seconds !== null && (
          <span className={`text-sm font-medium ${over ? "text-red-700" : "text-emerald-700"}`}>
            Length {seconds.toFixed(1)} s {over ? `, ${(seconds - LIMIT).toFixed(1)} s too long` : "of 60 s"}
          </span>
        )}
      </div>
      {preview && (
        <div className="space-y-2">
          <audio controls src={preview} className="w-full" data-testid="mix-preview" />
          {over ? (
            <p className="text-sm text-red-700">A spot can’t run over 60 seconds. Shorten or remove lines, make the voices again, then mix again.</p>
          ) : (
            <button type="button" className="btn" onClick={save} disabled={state === "saving"}>
              {state === "saving" ? "Saving…" : "Save this mix"}
            </button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

async function encodeMp3(buf: AudioBuffer): Promise<Blob> {
  // Loaded only when needed, to keep the encoder out of the first page load.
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
  const block = 1152;
  for (let i = 0; i < l.length; i += block) {
    const chunk = enc.encodeBuffer(l.subarray(i, i + block), r.subarray(i, i + block));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}
