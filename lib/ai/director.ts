import "server-only";
import type { Part } from "@google/genai";
import { z } from "zod";
import { COMPANY } from "@/lib/company";
import { geminiConfigured, geminiStructured } from "./gemini";

// The production director: an AI that reads the script, listens to every take and to the mix,
// and gives the notes a radio production director would. It uses Gemini (free tier), which can
// listen to audio.

const LineNote = z.object({
  line: z.number().int().describe("Line number, starting at 1"),
  heard: z.boolean().describe("true when you listened to a recording of this line"),
  voice_quality: z.string().describe("Microphone sound: clarity, distance, room echo, background noise, pops, hiss, distortion. One or two sentences."),
  delivery: z.string().describe("Performance: does the emotion and energy fit the character and the style, is it natural, any words missed, changed or mispronounced (quote them in Amharic)."),
  pace: z.enum(["too_slow", "good", "too_fast", "n/a"]),
  retake: z.boolean().describe("true if this line should be recorded again"),
  direction: z.string().describe("What to tell the voice actor for the next take, concrete and short, as a director would say it."),
});

export const DirectorReview = z.object({
  verdict: z.enum(["READY", "NEARLY", "NEEDS_WORK"]).describe("READY: can go on air; NEARLY: small fixes; NEEDS_WORK: retakes or script changes needed"),
  summary: z.string().describe("Two or three sentences for the producer"),
  script: z.object({
    strengths: z.array(z.string()),
    style_notes: z.array(z.string()).describe("Narrative style: hook in the first seconds, story or drama, characters, natural spoken Amharic, clarity of the offer, call to action, contact said twice"),
    suggestions: z.array(z.string()).describe("Concrete rewrites; quote the Amharic to change and give the new Amharic"),
  }),
  lines: z.array(LineNote),
  mix: z.array(z.string()).describe("Notes on the mix: music level and ducking, balance between voices, effects, loudness. Empty if you did not hear the mix."),
  top_actions: z.array(z.string()).describe("At most three most important things to do next, in order"),
});
export type DirectorReviewT = z.infer<typeof DirectorReview>;
export type SavedNotes = DirectorReviewT & { at: number; takeKeys: Record<number, string> };

export type DirectorInput = {
  scope: "all" | number; // the whole production, or one line (0-based)
  style: string;
  title: string;
  facts: unknown;
  lines: { speaker: string; text: string; cue: string }[];
  characters: { name: string; gender: string; description: string }[];
  takes: { line: number; mime: string; data: Buffer; stats: string }[];
  mix: { mime: string; data: Buffer; stats: string } | null;
};

const SYSTEM = `You are the production director at ${COMPANY.name}, Hawassa, Ethiopia. You oversee 60-second Amharic radio ads for the "${COMPANY.program}" on ${COMPANY.station}. You have twenty years in Ethiopian radio: you know how good Amharic sounds on air, how a scene should play, and how a professional voice recording sounds.

Your job: review the production and give the producer and voice actors clear, kind, practical notes, in English (quote Amharic words in Ge'ez script when you refer to them).

Script and narrative style: does it hook the listener in the first five seconds; does it follow the requested style (drama, announcer, testimonial, jingle-like); are characters believable; is the Amharic natural and spoken rather than written; is the offer clear; is there a call to action; is the contact said at least twice. Never suggest adding prices, discounts or claims that are not in the partner's facts.

Each recording (when you hear one): judge voice quality (clarity, distance from the mic, room echo, background noise, pops on "p/b", harsh "s", hiss, clipping or distortion, level jumps) and delivery (emotion and energy fit the character, natural rhythm, words missed or changed compared with the script, mispronounced names or numbers). Radio Amharic is read at about 4.6 syllables a second; say if a line is rushed or drags. Measured numbers are given with each take; trust them (peak above -1 dBFS means clipping; room noise above -50 dB is audible; good takes speak at about -20 LUFS before mixing).

The mix (when you hear it): music level and ducking under the voices, balance between voices, effects, total length within 60 seconds, loudness.

If you could not hear something clearly, say so instead of guessing. Do not invent problems: if a take is good, say it is good and set retake to false. Give a "lines" entry for every line you were asked about, in order.`;

export function directorConfigured() {
  return geminiConfigured() || process.env.AI_MOCK === "1";
}

export async function directorReview(input: DirectorInput): Promise<DirectorReviewT | { error: string }> {
  const only = input.scope === "all" ? null : input.scope;
  if (process.env.AI_MOCK === "1") return mockReview(input, only);
  if (!geminiConfigured()) return { error: "The production director needs the free Gemini key (GEMINI_API_KEY) in the hosting settings." };
  const script = input.lines
    .map((l, i) => `${i + 1}. ${l.speaker}: ${l.text}${l.cue ? `   [note: ${l.cue}]` : ""}`)
    .join("\n");
  const parts: Part[] = [
    {
      text: `Ad: "${input.title}" · style: ${input.style}
Characters: ${input.characters.map((c) => `${c.name} (${c.gender}): ${c.description}`).join("; ") || "narrator only"}
Partner facts: ${JSON.stringify(input.facts ?? {})}

Script:
${script}

${only === null ? "Review the whole production: the script, every recording below and the mix." : `Review only line ${only + 1}: the recording below and how the line works in the script. Return exactly one entry in "lines", for line ${only + 1}; keep "script" and "mix" short or empty.`}`,
    },
  ];
  for (const t of input.takes) {
    parts.push({ text: `Recording of line ${t.line + 1} (${input.lines[t.line]?.speaker}). Measured: ${t.stats}` });
    parts.push({ inlineData: { mimeType: t.mime, data: t.data.toString("base64") } });
  }
  if (input.mix) {
    parts.push({ text: `The full mixed ad. Measured: ${input.mix.stats}` });
    parts.push({ inlineData: { mimeType: input.mix.mime, data: input.mix.data.toString("base64") } });
  }
  const notHeard = input.lines.map((_, i) => i).filter((i) => (only === null || i === only) && !input.takes.some((t) => t.line === i));
  if (notHeard.length) parts.push({ text: `Not recorded yet: line ${notHeard.map((i) => i + 1).join(", ")}. For those give script notes only (heard false, pace "n/a").` });
  return geminiStructured(DirectorReview, SYSTEM, parts);
}

function mockReview(input: DirectorInput, only: number | null): DirectorReviewT {
  const idx = only === null ? input.lines.map((_, i) => i) : [only];
  return {
    verdict: "NEARLY",
    summary: "Test review (AI_MOCK): the script has a clear story and offer; a couple of takes need more energy.",
    script: {
      strengths: ["Clear offer and contact."],
      style_notes: ["The hook comes in the first line."],
      suggestions: only === null ? ["Say the phone number once more at the end."] : [],
    },
    lines: idx.map((i) => ({
      line: i + 1,
      heard: input.takes.some((t) => t.line === i),
      voice_quality: "Clean, a little far from the mic.",
      delivery: "Natural, could smile more.",
      pace: "good" as const,
      retake: i === 0,
      direction: "Come a little closer to the mic and smile as you say it.",
    })),
    mix: input.mix ? ["Music sits well under the voices."] : [],
    top_actions: ["Retake line 1 closer to the mic."],
  };
}
