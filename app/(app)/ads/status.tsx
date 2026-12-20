import type { Tone } from "@/components/ui";

export const SCRIPT_STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "slate" },
  SENT: { label: "Waiting for partner", tone: "amber" },
  APPROVED: { label: "Approved", tone: "green" },
  CHANGES: { label: "Changes asked", tone: "red" },
};

export const STYLE_LABEL: Record<string, string> = { DRAMA: "Drama", NARRATED: "Narrated", EITHER: "Either" };

export const MOODS = ["upbeat", "warm", "festive", "calm", "dramatic", "traditional"];

export function Notice({ msg, err }: { msg?: string; err?: string }) {
  return (
    <>
      {msg && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</p>}
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}
    </>
  );
}
