"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CEILING_DB, LIMIT, RATE, db, encodeMp3, limit, measureLufs } from "./mixer";

// Upload a finished audio ad made elsewhere (an earlier 1-minute mix). It becomes this ad's final mix,
// private until it is sent to the partner. Decoded and re-encoded in the browser so every spot is the same 48 kHz MP3.
export function UploadMix({ scriptId, hasMix }: { scriptId: string; hasMix: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [level, setLevel] = useState(true);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  async function upload() {
    const f = input.current?.files?.[0];
    setErr("");
    setDone("");
    if (!f) return setErr("Choose an audio file first.");
    if (f.size > 40 * 1024 * 1024) return setErr("That file is too large (over 40 MB).");
    if (hasMix && !window.confirm("This replaces the final mix this ad has now. Continue?")) return;
    try {
      setBusy("Reading the file…");
      const ctx = new AudioContext({ sampleRate: RATE });
      let buf: AudioBuffer;
      try {
        buf = await ctx.decodeAudioData(await f.arrayBuffer());
      } catch {
        throw new Error("This file could not be read. Use MP3, M4A, WAV or AAC.");
      } finally {
        void ctx.close();
      }
      if (buf.duration > LIMIT + 0.5) {
        throw new Error(`This file is ${buf.duration.toFixed(1)} seconds. A spot can be at most 60 seconds: trim it first.`);
      }
      // Copy (and cut a hair over 60 s down to exactly 60 s, with a short fade).
      const len = Math.min(buf.length, LIMIT * RATE);
      const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: RATE });
      for (let c = 0; c < 2; c++) out.copyToChannel(buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).subarray(0, len), c);
      if (len < buf.length) {
        const fade = Math.floor(RATE * 0.3);
        for (let c = 0; c < 2; c++) {
          const d = out.getChannelData(c);
          for (let i = 0; i < fade; i++) d[len - fade + i] *= 1 - i / fade;
        }
      }
      if (level) {
        setBusy("Matching the studio loudness (−16 LUFS)…");
        const now = await measureLufs(out);
        if (now > -70) {
          const g = db(Math.min(12, -16 - now));
          for (let c = 0; c < 2; c++) {
            const d = out.getChannelData(c);
            for (let i = 0; i < d.length; i++) d[i] *= g;
          }
          limit(out, db(CEILING_DB));
        }
      }
      setBusy("Making the MP3: 0%");
      const mp3 = await encodeMp3(out, (p) => setBusy(`Making the MP3: ${Math.round(p * 100)}%`));
      setBusy("Saving…");
      const durationMs = Math.round((len / RATE) * 1000);
      const res = await fetch(`/api/ads/audio/${scriptId}`, { method: "POST", body: mp3, headers: { "x-duration-ms": String(durationMs) } });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `Saving failed (${res.status}).`);
      setDone(`Saved: ${(durationMs / 1000).toFixed(1)} seconds. It stays private until you send it to the partner below.`);
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-2">
      <input ref={input} type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" className="input" disabled={Boolean(busy)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={level} onChange={(e) => setLevel(e.target.checked)} disabled={Boolean(busy)} />
        Match the studio loudness (−16 LUFS, peaks under −1 dB)
      </label>
      <button type="button" className="btn" onClick={upload} disabled={Boolean(busy)}>
        {busy || "Upload as the final mix"}
      </button>
      {err && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {done && <p className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{done}</p>}
    </div>
  );
}
