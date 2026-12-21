import "server-only";
import { createHash } from "node:crypto";

// ElevenLabs text-to-speech. Eleven v4 supports Amharic (language code "am").
const MODEL_ID = "eleven_v4";

export function ttsConfigured() {
  return Boolean(process.env.ELEVENLABS_API_KEY) || process.env.AI_MOCK === "1";
}

export function lineHash(text: string, voiceId: string) {
  return createHash("sha256").update(`${MODEL_ID}|${voiceId}|${text}`).digest("hex").slice(0, 32);
}

export async function speak(text: string, voiceId: string): Promise<{ mime: string; data: Buffer } | { error: string }> {
  if (process.env.AI_MOCK === "1") return { mime: "audio/wav", data: mockSpeech(text) };
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return { error: "The ElevenLabs API key is not set." };
  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: MODEL_ID, language_code: "am" }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { error: `ElevenLabs error ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}` };
  }
  return { mime: "audio/mpeg", data: Buffer.from(await res.arrayBuffer()) };
}

// Test-mode stand-in: a soft hum whose length follows the text, so mixing and the 60-second check can be tried.
function mockSpeech(text: string): Buffer {
  const rate = 22050;
  const seconds = Math.min(20, Math.max(1.5, text.length / 14));
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 2000, (n - i) / 2000);
    const v = Math.sin((2 * Math.PI * 180 * i) / rate) * 0.25 * env * (0.6 + 0.4 * Math.sin(i / 900));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

// Used when the voice library is empty, so one click still produces an ad. ElevenLabs premade voices.
export const FALLBACK_VOICES = {
  female: { name: "Rachel (ElevenLabs stock)", elevenVoiceId: "21m00Tcm4TlvDq8ikWAM" },
  male: { name: "Adam (ElevenLabs stock)", elevenVoiceId: "pNInz6obpgDQGcFmaJgB" },
};

async function elevenAudio(path: string, body: object): Promise<{ mime: string; data: Buffer } | { error: string }> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return { error: "The ElevenLabs API key is not set." };
  const res = await fetch(`https://api.elevenlabs.io${path}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    return { error: `ElevenLabs error ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}` };
  }
  return { mime: "audio/mpeg", data: Buffer.from(await res.arrayBuffer()) };
}

// A short sound effect, e.g. "busy Hawassa market, people chatting".
export async function soundEffect(description: string, seconds = 3) {
  if (process.env.AI_MOCK === "1") return { mime: "audio/wav", data: mockTone(seconds, 600, 0.15) };
  return elevenAudio("/v1/sound-generation", { text: description, duration_seconds: Math.min(30, Math.max(0.5, seconds)), prompt_influence: 0.5 });
}

// An instrumental music bed, long enough to sit under the whole spot.
export async function musicBed(mood: string, seconds = 62) {
  if (process.env.AI_MOCK === "1") return { mime: "audio/wav", data: mockTone(seconds, 262, 0.2) };
  return elevenAudio("/v1/music", {
    prompt: `${mood} instrumental background music for an Ethiopian radio advertisement, modern with a light Ethiopian feel, steady, no vocals, suitable to sit under speech`,
    music_length_ms: Math.round(seconds * 1000),
    force_instrumental: true,
  });
}

function mockTone(seconds: number, hz: number, level: number): Buffer {
  const rate = 22050;
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / 2000, (n - i) / 2000);
    buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / rate) * level * env * 32767), 44 + i * 2);
  }
  return buf;
}
