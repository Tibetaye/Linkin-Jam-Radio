import { db } from "@/lib/db";
import { geminiConfigured, geminiStructured } from "@/lib/ai/gemini";
import { azureConfigured, elevenConfigured } from "@/lib/ai/voices";
import { z } from "zod";

export const dynamic = "force-dynamic";

// Public status: which services are set up, and whether the Gemini key really answers.
// The real Gemini check runs at most once every 10 minutes; no keys or data are shown.
export async function GET() {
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
  return Response.json({
    writing: process.env.ANTHROPIC_API_KEY ? "claude" : geminiConfigured() ? "gemini" : "none",
    geminiWorks,
    geminiNote,
    azureVoices: azureConfigured(),
    elevenLabs: elevenConfigured(),
  });
}
