import { z } from "zod";

// The studio mixer settings saved with each ad, so a finished production can be reopened and changed.
// Defaults reproduce the standard broadcast mix exactly.

export const EQ_PRESETS = ["clear", "announcer", "warm", "bright", "flat"] as const;
export type EqPreset = (typeof EQ_PRESETS)[number];
export const EQ_LABEL: Record<EqPreset, string> = {
  clear: "Clear",
  announcer: "Announcer",
  warm: "Warm",
  bright: "Bright",
  flat: "Flat",
};

export const VOICE_FX = ["none", "room", "hall", "echo", "telephone"] as const;
export type VoiceFx = (typeof VOICE_FX)[number];
export const VOICE_FX_LABEL: Record<VoiceFx, string> = {
  none: "No effect",
  room: "Studio room",
  hall: "Big hall",
  echo: "Echo",
  telephone: "Telephone",
};

// Free sound effects made in the browser, placed as a line starts.
export const SFX = ["none", "whoosh", "ding", "doorbell", "phone", "applause", "impact", "pop", "cash"] as const;
export type SfxName = (typeof SFX)[number];
export const SFX_LABEL: Record<SfxName, string> = {
  none: "No sound effect",
  whoosh: "Whoosh",
  ding: "Ding",
  doorbell: "Doorbell",
  phone: "Phone ringing",
  applause: "Applause",
  impact: "Drum hit",
  pop: "Pop",
  cash: "Cash register",
};

export const LOUDNESS = [-14, -16, -23] as const;
export type Loudness = (typeof LOUDNESS)[number];
export const LOUDNESS_TEXT: Record<Loudness, string> = {
  [-14]: "Loud (social media)",
  [-16]: "Phone and WhatsApp",
  [-23]: "Radio station (EBU R128)",
};

const strip = z.object({
  gainDb: z.number().min(-24).max(12).default(0),
  mute: z.boolean().default(false),
  solo: z.boolean().default(false),
});

export const VoiceStrip = strip.extend({
  eq: z.enum(EQ_PRESETS).default("clear"),
  fx: z.enum(VOICE_FX).default("none"),
  fxMix: z.number().min(0).max(1).default(0.25),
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
  lineSfx: z.record(z.string(), z.enum(SFX)).default({}), // line index → built-in sound effect
  master: z.object({ loudness: z.union([z.literal(-14), z.literal(-16), z.literal(-23)]).default(-16) }).default({ loudness: -16 }),
  version: z.number().default(2),
});

export type VoiceStripT = z.infer<typeof VoiceStrip>;
export type MixSettings = z.infer<typeof MixSettingsSchema>;

export const DEFAULT_VOICE: VoiceStripT = { gainDb: 0, mute: false, solo: false, eq: "clear", comp: true, pan: 0, fx: "none", fxMix: 0.25 };

export function readMixSettings(raw: unknown, speakers: string[]): MixSettings {
  const parsed = MixSettingsSchema.safeParse(raw ?? {});
  const s = parsed.success ? parsed.data : MixSettingsSchema.parse({});
  // Settings saved before version 2 used the quiet station level by default; ads now default to the phone level.
  const v = (raw as { version?: number } | null)?.version;
  if (v === undefined) {
    if (raw && s.master.loudness === -23) s.master.loudness = -16;
    s.version = 2;
  }
  for (const sp of speakers) if (!s.voices[sp]) s.voices[sp] = { ...DEFAULT_VOICE };
  return s;
}
