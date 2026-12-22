"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RATE, encodeMp3 } from "./mixer";

const MAX_SECONDS = 90; // a bed only needs to cover the minute; it loops if shorter

// Upload a music bed of any size or common format: the browser decodes it, keeps the first 90 seconds
// (with a fade-out) and sends a small MP3, so long or high-quality files upload quickly.
export function MusicUpload({ moods }: { moods: string[] }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [mood, setMood] = useState(moods[0] ?? "warm");
  const [licence, setLicence] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setDone("");
    const f = file.current?.files?.[0];
    if (!f) return setErr("Choose a music file first.");
    if (f.size > 200 * 1024 * 1024) return setErr("That file is too large (over 200 MB).");
    try {
      setBusy("Reading the file…");
      const ac = new AudioContext({ sampleRate: RATE });
      let buf: AudioBuffer;
      try {
        buf = await ac.decodeAudioData(await f.arrayBuffer());
      } catch {
        throw new Error("This file could not be read. Use MP3, WAV, M4A or AAC.");
      } finally {
        void ac.close();
      }
      const len = Math.min(buf.length, MAX_SECONDS * RATE);
      const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: RATE });
      for (let c = 0; c < 2; c++) out.copyToChannel(buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).subarray(0, len), c);
      if (len < buf.length) {
        const fade = 2 * RATE;
        for (let c = 0; c < 2; c++) {
          const d = out.getChannelData(c);
          for (let i = 0; i < fade; i++) d[len - fade + i] *= 1 - i / fade;
        }
      }
      const mp3 = await encodeMp3(out, (p) => setBusy(`Preparing: ${Math.round(p * 100)}%`));
      setBusy("Uploading…");
      const title = name.trim() || f.name.replace(/\.[^.]+$/, "");
      const res = await fetch("/api/ads/music", {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "x-name": encodeURIComponent(title), "x-mood": encodeURIComponent(mood), "x-licence": encodeURIComponent(licence) },
        body: mp3,
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error ?? `Upload failed (${res.status}).`);
      setDone(`Uploaded “${title}”${len < buf.length ? ` (first ${MAX_SECONDS} seconds, with a fade-out)` : ""}.`);
      setName("");
      setLicence("");
      if (file.current) file.current.value = "";
      router.refresh();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setBusy("");
    }
  }

  return (
    <form onSubmit={upload} className="grid gap-4 sm:grid-cols-2" data-testid="music-upload">
      <label className="block"><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional: the file name is used" /></label>
      <label className="block">
        <span className="label">Mood</span>
        <select className="input" value={mood} onChange={(e) => setMood(e.target.value)}>{moods.map((m) => <option key={m}>{m}</option>)}</select>
      </label>
      <label className="block"><span className="label">Licence or source</span><input className="input" value={licence} onChange={(e) => setLicence(e.target.value)} /></label>
      <label className="block">
        <span className="label">File (MP3, WAV, M4A or AAC, any length)</span>
        <input ref={file} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac" className="input" required disabled={Boolean(busy)} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className="btn" disabled={Boolean(busy)}>{busy || "Upload"}</button>
        {err && <span className="text-sm text-red-700">{err}</span>}
        {done && <span className="text-sm text-emerald-700">{done}</span>}
      </div>
    </form>
  );
}
