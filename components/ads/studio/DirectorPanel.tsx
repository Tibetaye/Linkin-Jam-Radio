"use client";

import type { SavedNotes } from "@/lib/ai/director";

const VERDICT: Record<string, { label: string; cls: string }> = {
  READY: { label: "Ready for air", cls: "bg-emerald-600 text-white" },
  NEARLY: { label: "Nearly there", cls: "bg-amber-500 text-slate-900" },
  NEEDS_WORK: { label: "Needs work", cls: "bg-red-600 text-white" },
};
const PACE: Record<string, string> = { too_slow: "Too slow", good: "Good pace", too_fast: "Too fast", "n/a": "" };

export type LineNoteT = SavedNotes["lines"][number];

// One line's note, shown in the voice booth and in the full review.
export function LineNote({ n, stale }: { n: LineNoteT; stale: boolean }) {
  return (
    <div className={`space-y-1 rounded border p-2 text-xs ${n.retake ? "border-red-700 bg-red-950/40" : "border-emerald-800 bg-emerald-950/30"}`} data-testid={`director-line-${n.line}`}>
      <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-100">
        🎬 Director · line {n.line}
        {n.retake ? <span className="rounded bg-red-600 px-1.5 text-white">Retake</span> : n.heard && <span className="rounded bg-emerald-600 px-1.5 text-white">Keep</span>}
        {PACE[n.pace] && <span className="rounded bg-slate-700 px-1.5 text-slate-200">{PACE[n.pace]}</span>}
        {stale && <span className="rounded bg-slate-700 px-1.5 text-slate-300">about an earlier take</span>}
      </p>
      {n.heard && <p className="text-slate-300"><b className="text-slate-400">Voice: </b>{n.voice_quality}</p>}
      <p className="text-slate-300" lang="am"><b className="text-slate-400">Delivery: </b>{n.delivery}</p>
      {n.direction && <p className="text-amber-300" lang="am"><b>Direction: </b>{n.direction}</p>}
    </div>
  );
}

export function DirectorPanel({
  notes,
  keys,
  busy,
  configured,
  ready,
  onReview,
  onPickLine,
}: {
  notes: SavedNotes | null;
  keys: Record<number, string>;
  busy: string | null;
  configured: boolean;
  ready: boolean;
  onReview: () => void;
  onPickLine: (i: number) => void;
}) {
  const v = notes ? VERDICT[notes.verdict] : null;
  return (
    <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/60 p-3" data-testid="director">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">🎬 Production director</h3>
          <p className="text-[11px] text-slate-500">Reads the script, listens to every take and the mix, and gives notes on narrative style, voice quality and delivery (free, with Gemini).</p>
        </div>
        <button type="button" onClick={onReview} disabled={!configured || !ready || busy !== null} className="h-9 rounded bg-violet-600 px-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50" data-testid="director-review">
          {busy === "all" ? "Listening…" : notes ? "Review again" : "Review the production"}
        </button>
      </div>
      {!configured && <p className="text-xs text-amber-400">Add the free Gemini key (GEMINI_API_KEY) in the hosting settings to use the director.</p>}
      {busy === "all" && <p className="text-xs text-slate-400">The director is listening to the takes and the mix. This takes about half a minute.</p>}
      {notes && v && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${v.cls}`}>{v.label}</span>
            <span className="text-[11px] text-slate-500">Reviewed {new Date(notes.at).toLocaleString()}</span>
          </div>
          <p className="text-slate-200">{notes.summary}</p>
          {notes.top_actions.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-amber-400">Do next</p>
              <ol className="list-decimal space-y-0.5 pl-5 text-slate-200" lang="am">{notes.top_actions.map((a, i) => <li key={i}>{a}</li>)}</ol>
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-300">Script and narrative style</p>
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-300" lang="am">
                {notes.script.strengths.map((t, i) => <li key={`s${i}`} className="text-emerald-300">{t}</li>)}
                {notes.script.style_notes.map((t, i) => <li key={`n${i}`}>{t}</li>)}
                {notes.script.suggestions.map((t, i) => <li key={`g${i}`} className="text-amber-300">{t}</li>)}
              </ul>
              {notes.mix.length > 0 && (
                <>
                  <p className="pt-2 text-xs font-semibold text-slate-300">The mix</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-300">{notes.mix.map((t, i) => <li key={i}>{t}</li>)}</ul>
                </>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">Each line</p>
              {notes.lines.map((n) => (
                <button key={n.line} type="button" className="block w-full text-left" onClick={() => onPickLine(n.line - 1)} title="Open this line in the voice booth">
                  <LineNote n={n} stale={notes.takeKeys[n.line - 1] !== undefined && notes.takeKeys[n.line - 1] !== keys[n.line - 1]} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
