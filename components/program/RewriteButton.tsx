"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { writeTopicAnalysis } from "@/app/(app)/program/actions";
import { runStep } from "./recover";

export function RewriteButton({ date, position, label }: { date: string; position: number; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className="btn-ghost text-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          const r = await runStep(
            date,
            () => writeTopicAnalysis(date, position),
            (p, t) => p.some((x) => x.position === position && x.hasScript && x.updatedAt >= t),
          );
          if (!r.ok) setError(r.error);
          setBusy(false);
          router.refresh();
        }}
      >
        {busy ? "Writing… (up to 2 minutes)" : label}
      </button>
      {error && <span className="text-sm text-red-700">{error}</span>}
    </span>
  );
}
