import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { AdBrief, BriefFile, Partner } from "@prisma/client";
import { COMPANY } from "../company";
import type { Part } from "@google/genai";
import { filePart, geminiConfigured, geminiStructured } from "./gemini";

const claudeKey = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const Line = z.object({
  speaker: z.string().describe("NARRATOR, or the exact name of one of the characters"),
  text: z.string().describe("What is spoken, in Amharic (Ge'ez script). Numbers and phone numbers written the way they are said."),
  cue: z.string().describe("Producer note in English (delivery, music change), or an empty string"),
  sfx: z.string().describe("A sound effect to play as this line starts, described in English for a sound-effect generator (e.g. 'busy Hawassa market, people chatting, distant car horn'), or an empty string. Use 1 to 3 in a drama, none or one in a narrated read."),
});

const Character = z.object({
  name: z.string().describe("Short Amharic or English name used in the speaker field"),
  description: z.string().describe("Who they are and how they sound, in English"),
  gender: z.enum(["female", "male"]),
});

const Option = z.object({
  title: z.string().describe("Short English working title"),
  style: z.enum(["DRAMA", "NARRATED"]),
  characters: z.array(Character).describe("Empty for a narrated read; 2 or 3 for a drama, plus NARRATOR lines for the tag"),
  lines: z.array(Line),
  music_mood: z.enum(["upbeat", "warm", "festive", "calm", "dramatic", "traditional"]),
  estimated_seconds: z.number().describe("Estimated spoken length in seconds when read at a natural radio pace (aim for about 52)"),
  english_summary: z.string().describe("Two or three sentences in English explaining the idea, for staff who check the script"),
});

const CompanyFacts = z.object({
  business_name: z.string().describe("The business name as it should be said on air"),
  what_they_do: z.string().describe("One or two sentences in English"),
  products_services: z.array(z.string()).describe("Main products or services, in English"),
  offer: z.string().describe("The current offer or news to advertise, exactly as stated in the material, or empty"),
  selling_points: z.array(z.string()).describe("What makes them worth choosing, only as stated in the material"),
  contact: z.string().describe("Phone numbers, address, landmark, website or social media, exactly as given"),
  slogan: z.string().describe("Their slogan if the material has one, or empty"),
  missing: z.array(z.string()).describe("Important things the material does not say (e.g. no phone number), in English"),
});
export type CompanyFactsT = z.infer<typeof CompanyFacts>;

export const ScriptSet = z.object({
  company: CompanyFacts.describe("Step 1: the key facts extracted from the partner's material and the brief"),
  options: z.array(Option).describe("Step 2: exactly one script, built only from those facts"),
});
export type ScriptOption = z.infer<typeof Option>;

import { SPEECH_MAX_SECONDS, SPEECH_MIN_SECONDS, SPEECH_TARGET_SECONDS, WORDS_HINT, speechSeconds, spokenWords } from "../adLength";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const SYSTEM = `You are the head copywriter of ${COMPANY.name}, a media and promotion company in Hawassa, Ethiopia. You write 60-second Amharic radio advertisements that air during the "${COMPANY.program}" on ${COMPANY.station}.

Rules for every script:
- Write all spoken lines in natural, everyday Amharic (Ge'ez script) that listeners in Hawassa and Shashemene understand. Avoid stiff, translated-sounding phrasing.
- The finished spot is exactly one minute: about 2 seconds of music intro, the spoken lines, and about 3 seconds of musical ending, never over 60 seconds. So the spoken lines must take about ${SPEECH_TARGET_SECONDS} seconds at a natural radio pace (between ${SPEECH_MIN_SECONDS} and ${SPEECH_MAX_SECONDS} seconds), which is usually ${WORDS_HINT} Amharic words across all lines together. Use the whole minute: a script that is too short wastes paid airtime, and one that is too long cannot air.
- Structure it like a professional radio ad: a hook in the first 5 seconds, the main message and benefits in the middle, the offer, then the call to action with the business name and contact details at the end (say the phone number twice if there is room).
- Say the business name at least twice and end with a clear call to action that includes the contact details exactly as given (write phone numbers so they are read digit groups, as an announcer would say them).
- Use only facts from the brief and attached documents. Never invent prices, discounts, awards, health claims or guarantees. If something is missing, write around it.
- Respect the words-to-avoid list and the partner's pronunciation notes.
- DRAMA: a short, lively scene with 2 or 3 named characters in an everyday Ethiopian setting, then a NARRATOR tag line with the business name and contact. NARRATED: one warm, professional announcer voice (speaker NARRATOR only) over music.
- Put producer cues (music in, sound effects, music out) in the cue field in English, never in the spoken text.

Work in two steps. First, read everything the partner supplied and extract the key facts about the business: name, what they do, products or services, the current offer, selling points, contact details and slogan, and note anything important that is missing. Second, write ONE complete production script (a single option) that is ready to record: characters with clear voice descriptions, every spoken line, sound effects where they help the scene, and the music mood. Follow the requested style; if the brief says "either", choose the style that suits the business best.`;

function briefText(brief: AdBrief, partner: Partner) {
  const rows: [string, string | null | undefined][] = [
    ["Business", partner.name + (partner.nameAm ? ` (${partner.nameAm})` : "")],
    ["Sector", partner.sector],
    ["How to pronounce the name", partner.pronunciation],
    ["Approved claims and slogans", partner.approvedClaims],
    ["Words or claims to avoid", [partner.wordsToAvoid, brief.avoid].filter(Boolean).join("; ")],
    ["Campaign", brief.title],
    ["Main message", brief.message],
    ["Offer", brief.offer],
    ["Contact details to say on air", brief.contactLine],
    ["Target listeners", brief.audience],
    ["Tone", brief.tone],
    ["Requested style", brief.style === "EITHER" ? "either" : brief.style],
    ["Other notes", brief.notes],
  ];
  return rows
    .filter(([, v]) => v && String(v).trim())
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
}

export function aiConfigured() {
  return claudeKey() || geminiConfigured() || process.env.AI_MOCK === "1";
}

export async function writeScripts(
  brief: AdBrief & { files: BriefFile[] },
  partner: Partner,
): Promise<{ options: ScriptOption[]; company: CompanyFactsT | null } | { error: string }> {
  if (process.env.AI_MOCK === "1") {
    return {
      options: mockOptions(brief, partner),
      company: {
        business_name: partner.name, what_they_do: "Test-mode sample. With the Anthropic key set, Claude reads the uploaded documents and fills this in.",
        products_services: ["Sample product"], offer: brief.message, selling_points: ["Sample selling point"],
        contact: brief.contactLine ?? "", slogan: "", missing: ["Test mode: nothing was really read"],
      },
    };
  }

  if (!claudeKey()) return writeWithGemini(brief, partner);

  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const f of brief.files) {
    const data = Buffer.from(f.data).toString("base64");
    if (f.mime === DOCX) {
      const mammoth = await import("mammoth");
      const { value } = await mammoth.extractRawText({ buffer: Buffer.from(f.data) });
      content.push({ type: "text", text: `Document "${f.name}":\n${value.slice(0, 60000)}` });
    } else if (f.mime === "text/plain") {
      content.push({ type: "text", text: `Document "${f.name}":\n${Buffer.from(f.data).toString("utf8").slice(0, 60000)}` });
    } else if (f.mime === "application/pdf") {
      content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: f.name });
    } else if (["image/jpeg", "image/png", "image/gif", "image/webp"].includes(f.mime)) {
      content.push({
        type: "image",
        source: { type: "base64", media_type: f.mime as "image/jpeg" | "image/png" | "image/gif" | "image/webp", data },
      });
    }
  }
  content.push({
    type: "text",
    text: `Here is the brief${brief.files.length ? " (the attached files are the partner's own material)" : ""}:\n\n${briefText(brief, partner)}\n\nExtract the key facts, then write the production script from them.`,
  });

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: betaZodOutputFormat(ScriptSet) },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    });
    if (response.stop_reason === "refusal") {
      return { error: "Claude declined to write this ad. Check the brief for claims that might be unsafe, then try again." };
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return { error: "The scripts came back incomplete. Please try again." };
    }
    const option = await fitToMinute(response.parsed_output.options[0], (o) => resizeWithClaude(client, o));
    return { options: [option], company: response.parsed_output.company };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { error: "The Anthropic API key is missing or wrong." };
    if (e instanceof Anthropic.RateLimitError) return { error: "Too many requests right now. Wait a minute and try again." };
    if (e instanceof Anthropic.APIError) return { error: `Claude API error (${e.status ?? "network"}). Please try again.` };
    throw e;
  }
}

function resizeAsk(o: ScriptOption) {
  const secs = Math.round(speechSeconds(o.lines));
  const words = spokenWords(o.lines);
  const tooLong = secs > SPEECH_MAX_SECONDS;
  return tooLong
    ? `This 60-second radio script takes about ${secs} seconds to say (${words} Amharic words), which is too long: with the music intro and ending the spot must stay under 60 seconds. Rewrite it to take about ${SPEECH_TARGET_SECONDS} seconds (roughly ${Math.round((words * SPEECH_TARGET_SECONDS) / secs)} words). Keep the business name (said at least twice), the offer and the contact details exactly; cut what is least essential. Keep the same characters, style and music mood.\n\n${JSON.stringify(o)}`
    : `This 60-second radio script takes only about ${secs} seconds to say (${words} Amharic words), so the paid minute is not filled. Rewrite it to take about ${SPEECH_TARGET_SECONDS} seconds (roughly ${Math.round((words * SPEECH_TARGET_SECONDS) / Math.max(secs, 1))} words): develop the hook and the benefits, add a line or two of natural dialogue or detail, and repeat the call to action with the phone number. Use only facts already in the script and the material; do not invent prices, offers or claims. Keep the same characters, style and music mood.\n\n${JSON.stringify(o)}`;
}

async function resizeWithClaude(client: Anthropic, o: ScriptOption): Promise<ScriptOption | null> {
  try {
    const r = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Option) },
      system: SYSTEM,
      messages: [{ role: "user", content: resizeAsk(o) }],
    });
    return r.stop_reason === "refusal" ? null : r.parsed_output ?? null;
  } catch {
    return null;
  }
}

// Up to two passes to bring the speech to about 52 seconds: lengthen when it leaves the minute
// half-empty, shorten when it would not fit. Keeps whichever version is closest to the target.
async function fitToMinute(o: ScriptOption, resize: (o: ScriptOption) => Promise<ScriptOption | null>) {
  const off = (x: ScriptOption) => Math.abs(speechSeconds(x.lines) - SPEECH_TARGET_SECONDS);
  const ok = (x: ScriptOption) => {
    const s = speechSeconds(x.lines);
    return s >= SPEECH_MIN_SECONDS && s <= SPEECH_MAX_SECONDS;
  };
  let cur = o;
  for (let i = 0; i < 2 && !ok(cur); i++) {
    const next = await resize(cur);
    if (next && speechSeconds(next.lines) <= SPEECH_MAX_SECONDS + 3 && off(next) < off(cur)) cur = next;
  }
  return { ...cur, estimated_seconds: Math.round(speechSeconds(cur.lines)) };
}

async function docText(f: BriefFile): Promise<string | null> {
  if (f.mime === DOCX) {
    const mammoth = await import("mammoth");
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(f.data) });
    return value.slice(0, 60000);
  }
  if (f.mime === "text/plain") return Buffer.from(f.data).toString("utf8").slice(0, 60000);
  return null;
}

// The free route: the same instructions and output, written by Google Gemini.
async function writeWithGemini(brief: AdBrief & { files: BriefFile[] }, partner: Partner) {
  const parts: Part[] = [];
  for (const f of brief.files) {
    const text = await docText(f);
    if (text !== null) parts.push({ text: `Document "${f.name}":\n${text}` });
    else if (f.mime === "application/pdf" || f.mime.startsWith("image/")) parts.push(filePart(f.mime, Buffer.from(f.data)));
  }
  parts.push({
    text: `Here is the brief${brief.files.length ? " (the attached files are the partner's own material)" : ""}:\n\n${briefText(brief, partner)}\n\nExtract the key facts, then write the production script from them.`,
  });
  const res = await geminiStructured(ScriptSet, SYSTEM, parts);
  if ("error" in res) return res;
  const option = await fitToMinute(res.options[0], async (o) => {
    const r = await geminiStructured(Option, SYSTEM, [{ text: resizeAsk(o) }]);
    return "error" in r ? null : r;
  });
  return { options: [option], company: res.company };
}

// Development-only stand-in, used when AI_MOCK=1 so the app can be tried without an API key.
function mockOptions(brief: AdBrief, partner: Partner): ScriptOption[] {
  const name = partner.nameAm || partner.name;
  const contact = brief.contactLine || "";
  return [1].map((n) => ({
    title: `Sample option ${n} (test mode)`,
    style: n === 3 ? "NARRATED" : "DRAMA",
    characters:
      n === 3
        ? []
        : [
            { name: "ሰላም", description: "A cheerful young mother", gender: "female" as const },
            { name: "ዳዊት", description: "Her friendly neighbour", gender: "male" as const },
          ],
    lines:
      n === 3
        ? [
            { speaker: "NARRATOR", text: `ውድ አድማጮች፣ ${name} ለእናንተ አዲስ ዜና ይዞ መጥቷል።`, cue: "Music in, warm", sfx: "" },
            { speaker: "NARRATOR", text: `${brief.message}`, cue: "", sfx: "" },
            { speaker: "NARRATOR", text: `${name}። ${contact}`, cue: "Music out", sfx: "" },
          ]
        : [
            { speaker: "ሰላም", text: `ዳዊት፣ ${name}ን ሰምተሃል?`, cue: "", sfx: "busy street, people chatting" },
            { speaker: "ዳዊት", text: `አዎ! ${brief.message}`, cue: "", sfx: "" },
            { speaker: "NARRATOR", text: `${name}። ${contact}`, cue: "Music up and out", sfx: "" },
          ],
    music_mood: n === 3 ? "warm" : "upbeat",
    estimated_seconds: 30,
    english_summary: "Test-mode sample so the screens can be tried without an API key. Real scripts are written by Claude.",
  }));
}
