"use client";

import type { TakeInfo } from "@/app/(app)/ads/actions";
import { LineNote, type LineNoteT } from "./DirectorPanel";
import { SFX, SFX_LABEL, type SfxName } from "@/lib/mixSettings";

type Line = { speaker: string; text: string; cue: string };

export type BoothPhase = "idle" | "countdown" | "recording" | "saving";

// The voice booth: teleprompter, record button with 3-2-1 countdown and a room-noise check,
// the live microphone level, and every take of the line with ★ to keep the best one.
export function Booth({
  lines,
  line,
  setLine,
  takes,
  has,
  phase,
  count,
  elapsed,
  noise,
  micRef,
  micTextRef,
  onRecord,
  onStop,
  onChoose,
  onDelete,
  busyTake,
  note,
  noteStale,
  directorOn,
  directing,
  onDirect,
  sfx,
  onSfx,
  onPreviewSfx,
}: {
  lines: Line[];
  line: number;
  setLine: (i: number) => void;
  takes: TakeInfo[];
  has: boolean[];
  phase: BoothPhase;
  count: number;
  elapsed: number;
  noise: number | null;
  micRef: React.RefObject<HTMLDivElement | null>;
  micTextRef: React.RefObject<HTMLSpanElement | null>;
  onRecord: () => void;
  onStop: () => void;
  onChoose: (id: string) => void;
  onDelete: (id: string) => void;
  busyTake: string | null;
  note: LineNoteT | null;
  noteStale: boolean;
  directorOn: boolean;
  directing: string | null;
  onDirect: () => void;
  sfx: SfxName;
  onSfx: (name: SfxName) => void;
  onPreviewSfx: (name: SfxName) => void;
}) {
  const l = lines[line];
  const next = lines[line + 1];
  const mine = takes.filter((t) => t.lineIndex === line);
  const recordedLines = lines.filter((_, i) => takes.some((t) => t.lineIndex === i && t.starred && t.current)).length;
  const live = phase === "countdown" || phase === "recording";

  return (
    <div className="space-y-3" data-testid="booth">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-200">
          Voice booth · line {line + 1} of {lines.length}
        </h3>
        <div className="flex gap-1">
          <button type="button" className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 disabled:opacity-40" disabled={line === 0 || live} onClick={() => setLine(line - 1)}>
            ← Prev
          </button>
          <button type="button" className="rounded bg-slate-700 px-2 py-1 text-xs text-slate-200 disabled:opacity-40" disabled={line >= lines.length - 1 || live} onClick={() => setLine(line + 1)}>
            Next →
          </button>
        </div>
      </div>

      {/* line picker */}
      <div className="flex flex-wrap gap-1">
        {lines.map((x, i) => {
          const rec = takes.some((t) => t.lineIndex === i && t.starred && t.current);
          return (
            <button
              key={i}
              type="button"
              disabled={live}
              onClick={() => setLine(i)}
              title={`${x.speaker}${rec ? " · recorded" : has[i] ? " · machine voice" : " · not recorded"}`}
              className={`h-7 min-w-7 rounded px-1.5 text-xs font-semibold ${i === line ? "ring-2 ring-white" : ""} ${
                rec ? "bg-emerald-600 text-white" : has[i] ? "bg-sky-700 text-white" : "bg-slate-700 text-slate-300"
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-400">
        {recordedLines} of {lines.length} lines recorded. Green: recorded · blue: machine voice · grey: still to record.
      </p>

      {/* teleprompter */}
      <div className="rounded-lg border border-slate-700 bg-black/60 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">{l?.speaker}</p>
        {l?.cue && <p className="text-[11px] italic text-slate-400">{l.cue}</p>}
        <p lang="am" className="mt-1 text-xl leading-relaxed text-white sm:text-2xl" data-testid="prompter">
          {l?.text}
        </p>
        {next && (
          <p lang="am" className="mt-2 border-t border-slate-800 pt-2 text-sm text-slate-500">
            Next · {next.speaker}: {next.text}
          </p>
        )}
      </div>

      {/* sound effect for this line */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-2 text-slate-300">
          Sound effect as this line starts
          <select className="rounded bg-slate-800 px-2 py-1 text-slate-200" value={sfx} onChange={(e) => onSfx(e.target.value as SfxName)} data-testid="line-sfx">
            {SFX.map((n) => <option key={n} value={n}>{SFX_LABEL[n]}</option>)}
          </select>
        </label>
        {sfx !== "none" && (
          <button type="button" className="rounded bg-slate-700 px-2 py-1 text-slate-200" onClick={() => onPreviewSfx(sfx)}>▶ Hear it</button>
        )}
      </div>

      {/* record + meter */}
      <div className="flex items-center gap-4">
        {phase === "recording" ? (
          <button
            type="button"
            onClick={onStop}
            className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full bg-red-600 text-white shadow-[0_0_24px_rgba(239,68,68,0.7)]"
            data-testid="stop-take"
          >
            <span className="text-2xl leading-none">■</span>
            <span className="text-[11px]">Stop {elapsed.toFixed(1)}s</span>
          </button>
        ) : phase === "countdown" ? (
          <button type="button" onClick={onStop} className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-amber-500 text-4xl font-bold text-slate-900">
            {count}
          </button>
        ) : (
          <button
            type="button"
            onClick={onRecord}
            disabled={phase === "saving"}
            className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-full border-4 border-red-900 bg-red-600 text-white hover:bg-red-500 disabled:opacity-50"
            data-testid="record-take"
          >
            <span className="text-2xl leading-none">●</span>
            <span className="text-[11px]">{phase === "saving" ? "Saving…" : "Record"}</span>
          </button>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="relative h-4 overflow-hidden rounded bg-slate-800">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#10b981_0%,#10b981_60%,#facc15_70%,#facc15_90%,#ef4444_95%)]" />
            <div ref={micRef} className="absolute inset-y-0 right-0 bg-slate-800" style={{ width: "100%" }} />
            <div className="absolute inset-y-0 left-[70%] w-px bg-white/60" />
            <div className="absolute inset-y-0 left-[90%] w-px bg-white/60" />
          </div>
          <p className="flex justify-between text-[11px] text-slate-400">
            <span>Mic level: aim for the yellow when you speak</span>
            <span ref={micTextRef} className="tabular-nums" />
          </p>
          <p className="text-[11px] text-slate-400">
            {phase === "countdown"
              ? "Quiet please… checking the room noise"
              : noise !== null
                ? noise > -45
                  ? `Room noise ${noise.toFixed(0)} dB: noisy. Close doors and windows, or move somewhere quieter.`
                  : `Room noise ${noise.toFixed(0)} dB: quiet, good.`
                : "Press Record: a 3-2-1 countdown and a room-noise check come first. Hold the phone a hand’s width away."}
          </p>
        </div>
      </div>

      {/* the director's note for this line */}
      {note && <LineNote n={note} stale={noteStale} />}
      {directorOn && (has[line]) && (
        <button
          type="button"
          onClick={onDirect}
          disabled={directing !== null || live || phase === "saving"}
          className="rounded bg-violet-700 px-2 py-1 text-xs font-semibold text-white hover:bg-violet-600 disabled:opacity-50"
          data-testid="direct-take"
        >
          {directing === String(line) ? "🎬 Listening…" : "🎬 Ask the director about this take"}
        </button>
      )}

      {/* takes */}
      <div>
        <p className="mb-1 text-xs font-semibold text-slate-300">Takes for this line</p>
        {mine.length === 0 ? (
          <p className="text-xs text-slate-500">{has[line] ? "Using the machine voice. Record a take to replace it." : "No takes yet."}</p>
        ) : (
          <ul className="space-y-1" data-testid="takes">
            {mine.map((t) => (
              <li key={t.id} className={`flex flex-wrap items-center gap-2 rounded px-2 py-1 text-xs ${t.starred ? "bg-amber-500/15 ring-1 ring-amber-500/50" : "bg-slate-800"}`}>
                <button
                  type="button"
                  disabled={!t.current || busyTake !== null}
                  onClick={() => onChoose(t.id)}
                  aria-label={t.starred ? `Take ${t.takeNo} is used in the mix` : `Use take ${t.takeNo} in the mix`}
                  className={`text-lg leading-none ${t.starred ? "text-amber-400" : "text-slate-500 hover:text-amber-300"}`}
                  title={t.starred ? "Used in the mix" : "Keep this take"}
                >
                  {t.starred ? "★" : "☆"}
                </button>
                <span className="font-medium text-slate-200">Take {t.takeNo}</span>
                {t.durationMs > 0 && <span className="text-slate-400">{(t.durationMs / 1000).toFixed(1)} s</span>}
                {!t.current && <span className="rounded bg-slate-700 px-1 text-slate-300">older text</span>}
                <audio controls preload="none" src={`/api/ads/take/${t.id}`} className="h-8 max-w-[11rem] flex-1" />
                <button type="button" disabled={busyTake !== null} onClick={() => onDelete(t.id)} className="ml-auto text-slate-500 hover:text-red-400" aria-label={`Delete take ${t.takeNo}`}>
                  🗑
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
