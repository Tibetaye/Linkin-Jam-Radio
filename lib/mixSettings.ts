import { z } from "zod";

// The studio mixer settings saved with each ad, so a finished production can be reopened and changed.
// Defaults reproduce the standard broadcast mix exactly.

export const EQ_PRESETS = ["clear", "warm", "bright", "flat"] as const;
export type EqPreset = (typeof EQ_PRESETS)[number];
export const EQ_LABEL: Record<EqPreset, string> = {
  clear: "Clear",
  warm: "Warm",
  bright: "Bright",
  flat: "Flat",
};

const strip = z.object({
  gainDb: z.number().min(-24).max(12).default(0),
  mute: z.boolean().default(false),
  solo: z.boolean().default(false),
});

export const VoiceStrip = strip.extend({
  eq: z.enum(EQ_PRESETS).default("clear"),
  comp: z.boolean().default(true),
  pan: z.number().min(-1).max(1).default(0),
});

export const MixSettingsSchema = z.object({
  voices: z.record(z.string(), VoiceStrip).default({}),
  music: strip.extend({
    duckDb: z.number().min(6).max(30).default(17), // how far under the voice the music sits while someone speaks
    builtIn: z.boolean().default(false), // use the built-in music bed instead of a track
  }).default({ gainDb: 0, mute: false, solo: false, duckDb: 17, builtIn: false }),
  sfx: strip.default({ gainDb: 0, mute: false, solo: false }),
  master: z.object({ loudness: z.union([z.literal(-23), z.literal(-16)]).default(-23) }).default({ loudness: -23 }),
});

export type VoiceStripT = z.infer<typeof VoiceStrip>;
export type MixSettings = z.infer<typeof MixSettingsSchema>;

export const DEFAULT_VOICE: VoiceStripT = { gainDb: 0, mute: false, solo: false, eq: "clear", comp: true, pan: 0 };

export function readMixSettings(raw: unknown, speakers: string[]): MixSettings {
  const parsed = MixSettingsSchema.safeParse(raw ?? {});
  const s = parsed.success ? parsed.data : MixSettingsSchema.parse({});
  for (const sp of speakers) if (!s.voices[sp]) s.voices[sp] = { ...DEFAULT_VOICE };
  return s;
}
