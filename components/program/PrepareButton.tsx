"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { prepareTopics, writeTopicAnalysis } from "@/app/(app)/program/actions";
import type { ShowCode } from "@/lib/shows";

export function PrepareButton({ show, label, disabled }: { show: ShowCode; label: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setStatus("Searching the news and picking this week's topics… (about 1–2 minutes)");
    const picked = await prepareTopics(show).catch((e) => ({ ok: false as const, error: String(e) }));
    if (!picked.ok) {
      setError(picked.error);
      setBusy(false);
      setStatus(null);
      return;
    }
    const failed: number[] = [];
    for (let i = 1; i <= picked.count; i++) {
      setStatus(`Writing the analysis for topic ${i} of ${picked.count}…`);
      const r = await writeTopicAnalysis(picked.date, i).catch((e) => ({ ok: false as const, error: String(e) }));
      if (!r.ok) failed.push(i);
    }
    const msg = failed.length
      ? `Topic ${failed.join(", ")} could not be written yet. Press "Write again" on it below.`
      : `Done: ${picked.count} topics written. The Amharic text of each topic is below.`;
    setStatus("Opening the program…");
    router.push(`/program/${picked.date}?msg=${encodeURIComponent(msg)}`);
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn w-full" onClick={run} disabled={busy || disabled}>
        {busy ? "Working…" : label}
      </button>
      {status && <p className="text-sm text-slate-600">{status}</p>}
      {busy && <p className="text-xs text-slate-500">Keep this page open until it finishes. The text then opens on its own.</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
