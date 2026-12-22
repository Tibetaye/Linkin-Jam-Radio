"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RATE, encodeMp3 } from "./mixer";

// Waveform editor for the finished mix: select a part and cut it out (the gap closes) or silence it
// (timing stays), shorten long pauses automatically, undo/redo, listen, then save as the mix on file.
type Clip = { ch: Float32Array<ArrayBuffer>[]; len: number };

const FADE = Math.round(RATE * 0.01); // 10 ms crossfade/fade so edits never click
const MAX_UNDO = 12;

function copyClip(c: Clip): Clip {
  return { ch: c.ch.map((d) => d.slice(0, c.len)), len: c.len };
}

function cut(c: Clip, a: number, b: number): Clip {
  const len = c.len - (b - a);
  const ch = c.ch.map((d) => {
    const out = new Float32Array(len);
    out.set(d.subarray(0, a), 0);
    out.set(d.subarray(b, c.len), a);
    // crossfade across the joint: the tail before the cut blends into the audio after it
    for (let i = 0; i < FADE; i++) {
      const j = a - FADE + i;
      if (j < 0 || b - FADE + i < 0 || j >= len) continue;
      const t = i / FADE;
      out[j] = d[j] * (1 - t) + d[b - FADE + i] * t;
    }
    return out;
  });
  return { ch, len };
}

function silence(c: Clip, a: number, b: number): Clip {
  const n = copyClip(c);
  for (const d of n.ch) {
    for (let i = a; i < b; i++) {
      const fin = Math.min(1, (i - a) / FADE), fout = Math.min(1, (b - i) / FADE);
      d[i] *= 1 - Math.min(fin, fout);
    }
  }
  return n;
}

// Long pauses ("air") become short ones: any stretch quieter than -45 dBFS longer than `maxGap` seconds
// is shortened to `keep` seconds. Returns the clip and how many pauses were shortened.
function trimPauses(c: Clip, maxGap = 0.6, keep = 0.3): { clip: Clip; count: number; saved: number } {
  const thr = Math.pow(10, -45 / 20);
  const win = Math.round(RATE * 0.02);
  const quiet: boolean[] = [];
  for (let s = 0; s < c.len; s += win) {
    let m = 0;
    for (const d of c.ch) for (let i = s; i < Math.min(c.len, s + win); i++) m = Math.max(m, Math.abs(d[i]));
    quiet.push(m < thr);
  }
  const ranges: [number, number][] = [];
  let start = -1;
  for (let k = 0; k <= quiet.length; k++) {
    if (k < quiet.length && quiet[k]) { if (start < 0) start = k; continue; }
    if (start >= 0) {
      const a = start * win, b = Math.min(c.len, k * win);
      // leave the very start and end alone (music intro/outro)
      if (a > 0 && b < c.len && (b - a) / RATE > maxGap) {
        const keepS = Math.round(keep * RATE);
        ranges.push([a + Math.floor(keepS / 2), b - Math.ceil(keepS / 2)]);
      }
      start = -1;
    }
  }
  let clip = c;
  let saved = 0;
  for (const [a, b] of ranges.reverse()) { clip = cut(clip, a, b); saved += b - a; }
  return { clip, count: ranges.length, saved: saved / RATE };
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;

export function WaveEditor({ scriptId, version, dark = false }: { scriptId: string; version: number; dark?: boolean }) {
  const router = useRouter();
  const [clip, setClip] = useState<Clip | null>(null);
  const [undo, setUndo] = useState<Clip[]>([]);
  const [redo, setRedo] = useState<Clip[]>([]);
  const [sel, setSel] = useState<[number, number] | null>(null); // samples
  const [head, setHead] = useState(0); // playhead, samples
  const [zoom, setZoom] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const ctx = useRef<AudioContext | null>(null);
  const src = useRef<AudioBufferSourceNode | null>(null);
  const playStart = useRef<{ at: number; from: number; to: number } | null>(null);
  const drag = useRef<number | null>(null);
  const raf = useRef(0);
  const [width, setWidth] = useState(800);

  // load the mix on file
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setBusy("Loading the waveform…");
        const res = await fetch(`/api/ads/audio/${scriptId}?v=${version}`);
        if (!res.ok) throw new Error("No mix on file yet: export or upload one first.");
        const ac = new AudioContext({ sampleRate: RATE });
        const buf = await ac.decodeAudioData(await res.arrayBuffer());
        void ac.close();
        if (cancelled) return;
        const ch = [0, 1].map((c) => buf.getChannelData(Math.min(c, buf.numberOfChannels - 1)).slice());
        setClip({ ch, len: buf.length });
        setUndo([]); setRedo([]); setSel(null); setHead(0);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setBusy("");
      }
    })();
    return () => { cancelled = true; };
  }, [scriptId, version]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(300, Math.round(width * zoom));
  const H = 140;
  const total = clip ? clip.len / RATE : 0;
  const x2s = useCallback((x: number) => (clip ? Math.max(0, Math.min(clip.len, Math.round((x / W) * clip.len))) : 0), [clip, W]);
  const s2x = useCallback((s: number) => (clip ? (s / clip.len) * W : 0), [clip, W]);

  // draw
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !clip) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr;
    cv.style.width = `${W}px`; cv.style.height = `${H}px`;
    const g = cv.getContext("2d")!;
    g.scale(dpr, dpr);
    g.fillStyle = dark ? "#020617" : "#f8fafc"; g.fillRect(0, 0, W, H);
    // seconds grid
    g.fillStyle = dark ? "#334155" : "#cbd5e1"; g.font = "10px monospace";
    const step = zoom >= 4 ? 1 : zoom >= 2 ? 2 : 5;
    for (let t = 0; t <= total; t += step) { const x = (t / total) * W; g.fillRect(x, 0, 1, H); g.fillText(`${t}s`, x + 2, 10); }
    if (sel) { g.fillStyle = dark ? "rgba(56,189,248,0.25)" : "rgba(14,165,233,0.2)"; g.fillRect(s2x(sel[0]), 0, s2x(sel[1]) - s2x(sel[0]), H); }
    const per = clip.len / W;
    g.fillStyle = dark ? "#34d399" : "#0f766e";
    for (let x = 0; x < W; x++) {
      const a = Math.floor(x * per), b = Math.min(clip.len, Math.floor((x + 1) * per));
      let lo = 0, hi = 0;
      for (const d of clip.ch) for (let i = a; i < b; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
      const y1 = H / 2 - hi * (H / 2 - 8), y2 = H / 2 - lo * (H / 2 - 8);
      g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
    g.fillStyle = "#ef4444"; g.fillRect(s2x(head), 0, 2, H);
  }, [clip, sel, head, W, zoom, dark, total, s2x]);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    try { src.current?.stop(); } catch { /* already stopped */ }
    src.current = null;
    playStart.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => () => { stop(); void ctx.current?.close(); }, [stop]);

  function play() {
    if (!clip) return;
    stop();
    const ac = (ctx.current ??= new AudioContext({ sampleRate: RATE }));
    void ac.resume();
    const buf = ac.createBuffer(2, clip.len, RATE);
    clip.ch.forEach((d, c) => buf.copyToChannel(d.subarray(0, clip.len), c));
    const from = sel ? sel[0] : head >= clip.len - 1 ? 0 : head;
    const to = sel ? sel[1] : clip.len;
    const s = ac.createBufferSource();
    s.buffer = buf; s.connect(ac.destination);
    s.start(0, from / RATE, (to - from) / RATE);
    s.onended = () => { if (src.current === s) { stop(); setHead(to); } };
    src.current = s;
    playStart.current = { at: ac.currentTime, from, to };
    setPlaying(true);
    const loop = () => {
      const p = playStart.current;
      if (!p || !ctx.current) return;
      setHead(Math.min(p.to, p.from + Math.round((ctx.current.currentTime - p.at) * RATE)));
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
  }

  function apply(next: Clip, note: string) {
    if (!clip) return;
    stop();
    setUndo((u) => [...u.slice(-(MAX_UNDO - 1)), clip]);
    setRedo([]);
    setClip(next);
    setSel(null);
    setMsg(note);
  }

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return x2s(e.clientX - r.left);
  };

  const selLen = sel ? (sel[1] - sel[0]) / RATE : 0;
  const tb = dark ? "rounded bg-slate-800 px-2.5 py-1.5 text-sm hover:bg-slate-700 disabled:opacity-40" : "btn-ghost !px-2.5 !py-1.5 text-sm";

  async function save() {
    if (!clip) return;
    stop();
    try {
      setErr("");
      setBusy("Making the MP3…");
      const buf = new AudioBuffer({ numberOfChannels: 2, length: clip.len, sampleRate: RATE });
      clip.ch.forEach((d, c) => buf.copyToChannel(d.subarray(0, clip.len), c));
      const mp3 = await encodeMp3(buf, (f) => setBusy(`Making the MP3: ${Math.round(f * 100)}%`));
      setBusy("Saving…");
      const res = await fetch(`/api/ads/audio/${scriptId}`, {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "x-duration-ms": String(Math.round((clip.len / RATE) * 1000)), "x-edited": "1" },
        body: mp3,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Saving failed (${res.status})`);
      setMsg(`Saved the edited mix (${(clip.len / RATE).toFixed(1)} s). Broadcast master now uses it.`);
      setUndo([]); setRedo([]);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-2" data-testid="wave-editor">
      <div className="flex flex-wrap items-center gap-1.5">
        {playing ? (
          <button type="button" className={tb} onClick={stop}>❚❚ Stop</button>
        ) : (
          <button type="button" className={tb} onClick={play} disabled={!clip} data-testid="wave-play">▶ {sel ? "Play selection" : "Play"}</button>
        )}
        <button type="button" className={tb} disabled={!sel || selLen <= 0} onClick={() => sel && apply(cut(clip!, sel[0], sel[1]), `Cut ${selLen.toFixed(2)} s.`)} data-testid="wave-cut">✂ Cut out</button>
        <button type="button" className={tb} disabled={!sel || selLen <= 0} onClick={() => sel && apply(silence(clip!, sel[0], sel[1]), `Silenced ${selLen.toFixed(2)} s.`)} data-testid="wave-silence">🔇 Silence</button>
        <button
          type="button"
          className={tb}
          disabled={!clip}
          data-testid="wave-trim"
          onClick={() => {
            const r = trimPauses(clip!);
            if (!r.count) setMsg("No long pauses found (quieter than −45 dB for over 0.6 s).");
            else apply(r.clip, `Shortened ${r.count} long pause${r.count > 1 ? "s" : ""}, ${r.saved.toFixed(1)} s removed.`);
          }}
        >
          ⏩ Shorten long pauses
        </button>
        <button type="button" className={tb} disabled={!undo.length} onClick={() => { stop(); setRedo((r) => [clip!, ...r]); setClip(undo[undo.length - 1]); setUndo((u) => u.slice(0, -1)); setSel(null); setMsg("Undone."); }} data-testid="wave-undo">↶ Undo</button>
        <button type="button" className={tb} disabled={!redo.length} onClick={() => { stop(); setUndo((u) => [...u, clip!]); setClip(redo[0]); setRedo((r) => r.slice(1)); setSel(null); setMsg("Redone."); }}>↷ Redo</button>
        <span className="ml-auto flex items-center gap-1 text-xs">
          Zoom
          {[1, 2, 4, 8].map((z) => (
            <button key={z} type="button" className={`${tb} !px-2 !py-1 ${zoom === z ? (dark ? "!bg-sky-700" : "!bg-brand-soft") : ""}`} onClick={() => setZoom(z)}>{z}×</button>
          ))}
        </span>
      </div>
      <div ref={wrap} className={`overflow-x-auto rounded border ${dark ? "border-slate-800" : "border-slate-200"}`}>
        {clip ? (
          <canvas
            ref={canvas}
            className="block cursor-crosshair touch-none"
            data-testid="wave-canvas"
            onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); const s = pos(e); drag.current = s; setSel(null); setHead(s); }}
            onPointerMove={(e) => { if (drag.current === null) return; const s = pos(e); const a = Math.min(drag.current, s), b = Math.max(drag.current, s); setSel(b - a > RATE * 0.01 ? [a, b] : null); }}
            onPointerUp={() => { drag.current = null; }}
          />
        ) : (
          <div className="flex h-[140px] items-center justify-center text-sm opacity-70">{busy || err || "…"}</div>
        )}
      </div>
      <p className="font-mono text-xs opacity-80" data-testid="wave-info">
        {fmt(head / RATE)} / {fmt(total)}
        {sel && ` · selected ${fmt(sel[0] / RATE)}–${fmt(sel[1] / RATE)} (${selLen.toFixed(2)} s)`}
      </p>
      <p className="text-xs opacity-70">Drag across the waveform to select a breath, a pause or a wrong sound, then Cut out (the gap closes) or Silence (the timing stays).</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={dark ? "h-9 rounded bg-emerald-500 px-3 font-semibold text-slate-900 disabled:opacity-40" : "btn"} disabled={!clip || !undo.length || Boolean(busy)} onClick={save} data-testid="wave-save">
          {busy && clip ? busy : "Save the edited mix"}
        </button>
        {msg && <span className="text-sm" aria-live="polite">{msg}</span>}
        {err && clip && <span className={dark ? "text-sm text-red-300" : "text-sm text-red-700"}>{err}</span>}
      </div>
    </div>
  );
}

// Folded panel: the editor loads the audio only when opened.
export function WaveEditorPanel({
  scriptId,
  version,
  dark = false,
  emptyNote,
}: {
  scriptId: string;
  version: number | null; // null: no mix on file yet
  dark?: boolean;
  emptyNote?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className={`rounded-lg border p-2 text-sm ${dark ? "border-slate-800 bg-slate-900" : "border-slate-200"}`}
      data-testid="wave-details"
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary className={`cursor-pointer font-semibold ${dark ? "text-white" : ""}`}>✂ Edit the waveform: cut breaths, pauses and wrong sounds</summary>
      {open && version !== null && <div className="mt-2"><WaveEditor scriptId={scriptId} version={version} dark={dark} /></div>}
      {open && version === null && <div className="mt-2 text-sm opacity-80" data-testid="wave-empty">{emptyNote ?? "Export or upload the mix first, then edit it here."}</div>}
    </details>
  );
}
