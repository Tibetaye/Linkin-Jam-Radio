"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { nextAirDate, prepareTopics, programProgress, writeTopicAnalysis } from "@/app/(app)/program/actions";
import type { ShowCode } from "@/lib/shows";
import { runStep } from "./recover";

export function PrepareButton({ show, label, disabled }: { show: ShowCode; label: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const date = await nextAirDate(show);
      setStatus("Reading this week's news and picking the topics… (about 1 minute)");
      const picked = await runStep(
        date,
        () => prepareTopics(show),
        (p, t) => p.length > 0 && p.every((x) => x.updatedAt >= t),
        () => setStatus("The connection dropped, but the app is still working. Waiting for the topics…"),
      );
      if (!picked.ok) throw new Error(picked.error);
      const count = "count" in picked ? picked.count : (await programProgress(date)).length;
      const failed: number[] = [];
      for (let i = 1; i <= count; i++) {
        setStatus(`Writing the Amharic text for topic ${i} of ${count}…`);
        const r = await runStep(
          date,
          () => writeTopicAnalysis(date, i),
          (p, t) => p.some((x) => x.position === i && x.hasScript && x.updatedAt >= t),
          () => setStatus(`The connection dropped, but the app is still writing topic ${i}. Waiting…`),
        );
        if (!r.ok) failed.push(i);
      }
      const msg = failed.length
        ? `Topic ${failed.join(", ")} could not be written yet. Press "Write again" on it below.`
        : `Done: ${count} topics written. The Amharic text of each topic is below.`;
      setStatus("Opening the program…");
      router.push(`/program/${date}?msg=${encodeURIComponent(msg)}`);
    } catch (e) {
      setError(e instanceof Error && !/load failed|failed to fetch|network/i.test(e.message) ? e.message : "The connection was lost. Check your internet and press the button again.");
      setStatus(null);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn w-full" onClick={run} disabled={busy || disabled}>
        {busy ? "Working…" : label}
      </button>
      {status && <p className="text-sm text-slate-600">{status}</p>}
      {busy && <p className="text-xs text-slate-500">Keep this page open and the screen on until it finishes. The text then opens on its own.</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
