import { db } from "@/lib/db";
import { geminiConfigured, geminiStructured } from "@/lib/ai/gemini";
import { gatherFeeds } from "@/lib/ai/feeds";
import { findWeeklyTopics } from "@/lib/ai/programWriter";
import { todayIso } from "@/lib/dates";
import { azureConfigured, elevenConfigured } from "@/lib/ai/voices";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
  // ?probe=feeds lists how many recent stories each news feed gave (no AI call).
  let feeds: Record<string, number> | null = null;
  if (new URL(req.url).searchParams.get("probe") === "feeds") {
    feeds = {};
    for (const kind of ["news", "culture", "knowledge"] as const) {
      const { items } = await gatherFeeds(kind, 7, 500);
      for (const i of items) feeds[`${kind}: ${i.outlet}`] = (feeds[`${kind}: ${i.outlet}`] ?? 0) + 1;
    }
  }
  // Temporary: ?probe=program finds this week's topics once (cached 10 minutes), to check the free route end to end.
  let program: unknown = null;
  if (geminiConfigured() && new URL(req.url).searchParams.get("probe") === "program") {
    const cached = await db.appSetting.findUnique({ where: { key: "healthProgram" } });
    const c = cached ? (JSON.parse(cached.value) as { at: number; result: unknown }) : null;
    if (c && Date.now() - c.at < 600_000) program = c.result;
    else {
      await db.appSetting.upsert({ where: { key: "healthProgram" }, create: { key: "healthProgram", value: JSON.stringify({ at: Date.now(), result: "running" }) }, update: { value: JSON.stringify({ at: Date.now(), result: "running" }) } });
      const r = await findWeeklyTopics("SAT", todayIso());
      program = "error" in r ? r.error : r.topics.map((t) => t);
      const value = JSON.stringify({ at: Date.now(), result: program });
      await db.appSetting.upsert({ where: { key: "healthProgram" }, create: { key: "healthProgram", value }, update: { value } });
    }
  }
  const dbVars = Object.keys(process.env)
    .filter((k) => /DATABASE|POSTGRES|PRISMA/.test(k))
    .sort()
    .map((k) => {
      try {
        const u = new URL(process.env[k] ?? "");
        return `${k}: ${u.protocol}//${u.hostname}:${u.port || "-"} ${[...u.searchParams.keys()].join(",")}`;
      } catch {
        return `${k}: (not an address)`;
      }
    });
  return Response.json({
    program,
    dbVars,
    feeds,
    writing: process.env.ANTHROPIC_API_KEY ? "claude" : geminiConfigured() ? "gemini" : "none",
    geminiWorks,
    geminiNote,
    azureVoices: azureConfigured(),
    elevenLabs: elevenConfigured(),
  });
}
