import "server-only";
import { db } from "@/lib/db";

// What a partner may see of one ad: only the newest version the company sent them
// (never a draft), and its audio only if that exact mix was sent (released).
export async function sharedScriptId(briefId: string): Promise<string | null> {
  const s = await db.adScript.findFirst({
    where: { briefId, status: { not: "DRAFT" } },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  return s?.id ?? null;
}

// True when this script's mixed audio is the one audio file the partner may play.
export async function partnerMayHear(scriptId: string): Promise<boolean> {
  const s = await db.adScript.findUnique({
    where: { id: scriptId },
    select: { briefId: true, status: true, audio: { select: { releasedAt: true } } },
  });
  if (!s || s.status === "DRAFT" || !s.audio?.releasedAt) return false;
  return (await sharedScriptId(s.briefId)) === scriptId;
}
