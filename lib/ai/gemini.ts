import "server-only";
import { ApiError, GoogleGenAI, type Part } from "@google/genai";
import { z } from "zod";

// Google Gemini, used when no Anthropic key is set. The free tier (a key from aistudio.google.com,
// no card needed) is enough for a few programs and scripts a week. Note: on the free tier Google may
// use prompts to improve its products, so nothing confidential should go into a brief.
const MODEL = () => process.env.GEMINI_MODEL || "gemini-flash-latest";

// Accepts the key under GEMINI_API_KEY, or a close spelling typed in the hosting settings
// (e.g. "GEMINI_API_Key" or "GEMENI_API_KEY").
export function geminiKey(): string | undefined {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  const name = Object.keys(process.env).find((k) => /^GEM[A-Z]*APIKEY$/.test(k.toUpperCase().replace(/[^A-Z]/g, "")));
  return name ? process.env[name]?.trim() : undefined;
}

export function geminiConfigured() {
  return Boolean(geminiKey());
}

type Fail = { error: string };

function geminiError(e: unknown): Fail {
  if (e instanceof ApiError) {
    if (e.status === 400 && /api key/i.test(e.message)) return { error: "The Gemini API key is wrong." };
    if (e.status === 401 || e.status === 403) return { error: "The Gemini API key is missing or wrong." };
    if (e.status === 429) return { error: "The free Gemini limit is used up for now. Wait a minute (or until tomorrow) and try again." };
    return { error: `Gemini error (${e.status}). Please try again.` };
  }
  throw e;
}

function client() {
  return new GoogleGenAI({ apiKey: geminiKey(), apiVersion: "v1beta" });
}

// A file the partner supplied, passed to Gemini as-is (PDF, image) or as text.
export function filePart(mime: string, data: Buffer): Part {
  return { inlineData: { mimeType: mime, data: data.toString("base64") } };
}

// Asks for JSON that matches the schema, then checks it with zod.
export async function geminiStructured<T extends z.ZodType>(
  schema: T,
  system: string,
  parts: Part[],
): Promise<z.infer<T> | Fail> {
  try {
    const res = await client().models.generateContent({
      model: MODEL(),
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: system,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchema(schema),
        maxOutputTokens: 32000,
      },
    });
    const text = res.text;
    if (!text) return { error: "Gemini sent back an empty answer. Please try again." };
    const parsed = schema.safeParse(JSON.parse(text));
    if (!parsed.success) return { error: "Gemini's answer was incomplete. Please try again." };
    return parsed.data;
  } catch (e) {
    if (e instanceof SyntaxError) return { error: "Gemini's answer was cut off. Please try again." };
    return geminiError(e);
  }
}

// Research with Google Search. Returns notes with links.
export async function geminiResearch(system: string, prompt: string, domains: string[] | null): Promise<string | Fail> {
  const restrict = domains ? `\n\nUse only these sources: ${domains.join(", ")}. Give the link for every story.` : "";
  try {
    const res = await client().models.generateContent({
      model: MODEL(),
      contents: prompt + restrict,
      config: { systemInstruction: system, tools: [{ googleSearch: {} }] },
    });
    const text = res.text?.trim();
    const links = (res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [])
      .map((c) => (c.web?.uri ? `- ${c.web.title ?? "source"}: ${c.web.uri}` : ""))
      .filter(Boolean);
    if (!text) return { error: "The search came back empty. Please try again." };
    return links.length ? `${text}\n\nSources found:\n${links.join("\n")}` : text;
  } catch (e) {
    return geminiError(e);
  }
}

function jsonSchema(schema: z.ZodType) {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  void _drop;
  return rest;
}
