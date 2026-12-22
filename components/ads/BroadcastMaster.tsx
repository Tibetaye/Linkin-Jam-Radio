"use client";

import { useEffect, useRef, useState } from "react";
import { makeMasterFiles, type MasterReport, type MasterTarget } from "./broadcast";

type Files = { wav: string; mp3: string; report: MasterReport; target: MasterTarget };

const LOUDNESS: { v: MasterTarget["lufs"]; label: string }[] = [
  { v: -23, label: "−23 LUFS · EBU R128 broadcast (radio and TV)" },
  { v: -16, label: "−16 LUFS · phones and podcasts" },
  { v: -14, label: "−14 LUFS · Spotify and YouTube" },
];

// "Broadcast master": turns the ad's audio into the EBU R128 delivery spec and offers a 24-bit WAV and an MP3 320.
export function BroadcastMaster({
  getSource,
  name,
  dark = false,
  disabled = false,
  onBefore,
}: {
  getSource: () => Promise<AudioBuffer>;
  name: string;
  dark?: boolean;
  disabled?: boolean;
  onBefore?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [lufs, setLufs] = useState<MasterTarget["lufs"]>(-23);
  const [tp, setTp] = useState<MasterTarget["truePeak"]>(-1);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [files, setFiles] = useState<Files | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  async function make() {
    setErr("");
    setFiles(null);
    onBefore?.();
    try {
      setBusy("Preparing the audio…");
      await new Promise((r) => setTimeout(r, 20));
      const src = await getSource();
      const target = { lufs, truePeak: tp };
      const t0 = performance.now();
      const out = await makeMasterFiles(src, target, setBusy);
      console.info(`broadcast master: ${Math.round(performance.now() - t0)} ms`, out.report);
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      const wav = URL.createObjectURL(out.wav);
      const mp3 = URL.createObjectURL(out.mp3);
      urls.current = [wav, mp3];
      setFiles({ wav, mp3, report: out.report, target });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  const btn = dark
    ? "h-9 rounded bg-sky-600 px-3 font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
    : "btn-ghost";
  const panel = dark ? "border-slate-700 bg-slate-900 text-slate-200" : "border-slate-200 bg-white text-ink";
  const input = dark ? "w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm" : "input";
  const ok = (good: boolean) => (good ? (dark ? "text-emerald-400" : "text-emerald-700") : dark ? "text-amber-400" : "text-amber-700");
  const r = files?.report;
  const tag = files ? `${files.target.lufs}LUFS` : "";

  return (
    <div className="relative">
      <button type="button" className={btn} disabled={disabled} onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="broadcast-open">
        📡 Broadcast master
      </button>
      {open && (
        <div className={`fixed inset-x-3 top-full z-30 mt-2 space-y-3 sm:absolute sm:inset-x-auto sm:left-0 sm:w-96 rounded-lg border p-3 text-sm shadow-xl ${panel}`} data-testid="broadcast-panel">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold">Broadcast master · EBU R128</p>
            <button type="button" className="px-1 opacity-60 hover:opacity-100" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
          </div>
          <p className="text-xs opacity-75">48 kHz stereo · loudness range kept under 8 LU · 24-bit WAV master and MP3 320 kbps to send to the station.</p>
          <label className="block">
            <span className="mb-1 block text-xs opacity-75">Loudness</span>
            <select className={input} value={lufs} onChange={(e) => setLufs(Number(e.target.value) as MasterTarget["lufs"])} disabled={Boolean(busy)}>
              {LOUDNESS.map((l) => <option key={l.v} value={l.v}>{l.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs opacity-75">True peak ceiling</span>
            <select className={input} value={tp} onChange={(e) => setTp(Number(e.target.value) as MasterTarget["truePeak"])} disabled={Boolean(busy)}>
              <option value={-1}>−1 dBTP · radio standard</option>
              <option value={-2}>−2 dBTP · strict TV</option>
            </select>
          </label>
          <button type="button" className={dark ? "h-9 w-full rounded bg-sky-600 font-semibold text-white hover:bg-sky-500 disabled:opacity-50" : "btn w-full"} onClick={make} disabled={Boolean(busy)} data-testid="broadcast-make">
            {busy || "Make the broadcast master"}
          </button>
          {err && <p className={dark ? "rounded bg-red-950 px-2 py-1 text-red-300" : "rounded bg-red-50 px-2 py-1 text-red-700"}>{err}</p>}
          {files && r && (
            <div className="space-y-2" data-testid="broadcast-report">
              <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-xs">
                <dt className="opacity-70">Integrated</dt><dd className={ok(Math.abs(r.lufs - files.target.lufs) <= 0.5)}>{r.lufs.toFixed(1)} LUFS</dd>
                <dt className="opacity-70">True peak</dt><dd className={ok(r.truePeak <= files.target.truePeak)}>{r.truePeak.toFixed(1)} dBTP</dd>
                <dt className="opacity-70">Loudness range</dt><dd className={ok(r.lra <= 8)}>{r.lra.toFixed(1)} LU{r.lraBefore > 8 ? ` (was ${r.lraBefore.toFixed(1)})` : ""}</dd>
                <dt className="opacity-70">Format</dt><dd>48 kHz · {r.seconds.toFixed(1)} s</dd>
              </dl>
              <div>
                <p className="mb-1 text-xs opacity-75">Listen to the master before you download it:</p>
                <audio controls src={files.wav} className="h-9 w-full" data-testid="broadcast-listen" />
              </div>
              <div className="flex flex-wrap gap-2">
                <a className={dark ? "rounded bg-emerald-500 px-3 py-1.5 font-semibold text-slate-900" : "btn"} href={files.wav} download={`${name} - broadcast ${tag}.wav`} data-testid="broadcast-wav">⬇ WAV 24-bit (master)</a>
                <a className={dark ? "rounded bg-slate-700 px-3 py-1.5 font-semibold text-white" : "btn-ghost"} href={files.mp3} download={`${name} - broadcast ${tag}.mp3`} data-testid="broadcast-mp3">⬇ MP3 320</a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// For an ad whose audio was uploaded as a finished file: masters the file on record.
export function FileBroadcastMaster({ scriptId, name, version }: { scriptId: string; name: string; version: number }) {
  return (
    <BroadcastMaster
      name={name}
      getSource={async () => {
        const res = await fetch(`/api/ads/audio/${scriptId}?v=${version}`);
        if (!res.ok) throw new Error("Upload the audio file first.");
        const ctx = new AudioContext();
        try {
          return await ctx.decodeAudioData(await res.arrayBuffer());
        } finally {
          void ctx.close();
        }
      }}
    />
  );
}
