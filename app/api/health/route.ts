import { db } from "@/lib/db";
import { geminiConfigured, geminiResearch, geminiStructured } from "@/lib/ai/gemini";
import { azureConfigured, elevenConfigured } from "@/lib/ai/voices";
import { z } from "zod";

export const dynamic = "force-dynamic";

// Public status: which services are set up, and whether the Gemini key really answers.
// The real Gemini check runs at most once every 10 minutes; no keys or data are shown.
function dbProblem(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const code = (e as { errorCode?: string; code?: string })?.errorCode ?? (e as { code?: string })?.code;
  if (/Environment variable not found: (\w+)/.test(msg)) return `missing setting ${msg.match(/Environment variable not found: (\w+)/)![1]}`;
  if (/must start with the protocol/.test(msg)) return "DATABASE_URL is not a valid database address";
  if (code === "P1000" || /Authentication failed/i.test(msg)) return "database password rejected (P1000)";
  if (code === "P1001" || /Can't reach database/i.test(msg)) return "database cannot be reached (P1001)";
  if (/quota|compute time|exceeded/i.test(msg)) return "database plan limit reached";
  const clean = msg
    .replace(/\w+:\/\/\S+/g, "[address]")
    .replace(/`[^`]*`/g, "[…]")
    .replace(/\s+/g, " ")
    .slice(-300);
  return `${code ? `database error ${code}` : "database error"}: ${clean}`;
}

export async function GET(req: Request) {
  try {
    await db.$queryRaw`SELECT 1`;
  } catch (e) {
    return Response.json({ database: "error", problem: dbProblem(e), databaseUrlSet: Boolean(process.env.DATABASE_URL) }, { status: 500 });
  }
  let geminiWorks: boolean | null = null;
  let geminiNote: string | null = null;
  if (geminiConfigured()) {
    const cached = await db.appSetting.findUnique({ where: { key: "healthGemini" } });
    const c = cached ? (JSON.parse(cached.value) as { at: number; ok: boolean; note: string | null }) : null;
    if (c && Date.now() - c.at < (c.ok ? 10 * 60_000 : 60_000)) {
      geminiWorks = c.ok;
      geminiNote = c.note;
    } else {
      const res = await geminiStructured(z.object({ greeting: z.string() }), "Reply briefly.", [{ text: "Say hello in Amharic." }]);
      geminiWorks = !("error" in res);
      geminiNote = "error" in res ? res.error : null;
      const value = JSON.stringify({ at: Date.now(), ok: geminiWorks, note: geminiNote });
      await db.appSetting.upsert({ where: { key: "healthGemini" }, create: { key: "healthGemini", value }, update: { value } });
    }
  }
  // ?probe=search also tries one Google Search request (at most every 2 minutes).
  let search: string | null = null;
  if (geminiConfigured() && new URL(req.url).searchParams.get("probe") === "search") {
    const cached = await db.appSetting.findUnique({ where: { key: "healthSearch" } });
    const c = cached ? (JSON.parse(cached.value) as { at: number; note: string }) : null;
    if (c && Date.now() - c.at < 120_000) search = c.note;
    else {
      const r = await geminiResearch("Reply in one sentence.", "What is one news headline from Ethiopia this week? Give the source link.", null);
      search = typeof r === "string" ? "works" : r.error;
      const value = JSON.stringify({ at: Date.now(), note: search });
      await db.appSetting.upsert({ where: { key: "healthSearch" }, create: { key: "healthSearch", value }, update: { value } });
    }
  }
  return Response.json({
    search,
    writing: process.env.ANTHROPIC_API_KEY ? "claude" : geminiConfigured() ? "gemini" : "none",
    geminiWorks,
    geminiNote,
    azureVoices: azureConfigured(),
    elevenLabs: elevenConfigured(),
  });
}
