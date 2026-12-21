import "server-only";
import { createHash } from "node:crypto";

// ElevenLabs text-to-speech. Eleven v4 supports Amharic (language code "am").
const MODEL_ID = "eleven_v4";

export function elevenConfigured() {
  return Boolean(process.env.ELEVENLABS_API_KEY) || process.env.AI_MOCK === "1";
}

// Microsoft Azure Speech: free tier (F0) gives 500,000 characters of neural voices a month,
// with two Amharic voices, Mekdes (female) and Ameha (male).
export function azureConfigured() {
  return Boolean(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION);
}

// True when the app can make a voice line by itself (recording in the app always works).
export function ttsConfigured() {
  return elevenConfigured() || azureConfigured();
}

export const AZURE_PREFIX = "azure:";

export function lineHash(text: string, voiceId: string) {
  return createHash("sha256").update(`${MODEL_ID}|${voiceId}|${text}`).digest("hex").slice(0, 32);
}

function escapeXml(t: string) {
  return t.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}

async function azureSpeak(text: string, voice: string): Promise<{ mime: string; data: Buffer } | { error: string }> {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) return { error: "The Azure Speech key or region is not set." };
  const ssml = `<speak version="1.0" xml:lang="am-ET"><voice name="${escapeXml(voice)}"><prosody rate="+5%">${escapeXml(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
      "User-Agent": "radio-app",
    },
    body: ssml,
  });
  if (res.status === 401 || res.status === 403) return { error: "The Azure Speech key or region is wrong." };
  if (res.status === 429) return { error: "The free Azure voice limit is used up for now. Try again later." };
  if (!res.ok) return { error: `Azure Speech error ${res.status}.` };
  return { mime: "audio/mpeg", data: Buffer.from(await res.arrayBuffer()) };
}

export async function speak(text: string, voiceId: string): Promise<{ mime: string; data: Buffer } | { error: string }> {
  if (process.env.AI_MOCK === "1") return { mime: "audio/wav", data: mockSpeech(text) };
  if (voiceId.startsWith(AZURE_PREFIX)) return azureSpeak(text, voiceId.slice(AZURE_PREFIX.length));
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

// Used when the voice library is empty, so one click still produces an ad.
const ELEVEN_STOCK = {
  female: { name: "Rachel (ElevenLabs stock)", elevenVoiceId: "21m00Tcm4TlvDq8ikWAM" },
  male: { name: "Adam (ElevenLabs stock)", elevenVoiceId: "pNInz6obpgDQGcFmaJgB" },
};
export const AZURE_STOCK = {
  female: { name: "Mekdes (Azure, free)", elevenVoiceId: `${AZURE_PREFIX}am-ET-MekdesNeural` },
  male: { name: "Ameha (Azure, free)", elevenVoiceId: `${AZURE_PREFIX}am-ET-AmehaNeural` },
};
export function fallbackVoices() {
  return process.env.ELEVENLABS_API_KEY || !azureConfigured() ? ELEVEN_STOCK : AZURE_STOCK;
}

// Whether a voice in the library can be used with the keys that are set.
export function voiceUsable(voiceId: string) {
  if (process.env.AI_MOCK === "1") return true;
  return voiceId.startsWith(AZURE_PREFIX) ? azureConfigured() : Boolean(process.env.ELEVENLABS_API_KEY);
}

// A line recorded by a voice actor in the app is marked with this hash, tied to the line's text.
export function recordedHash(text: string) {
  return "rec:" + createHash("sha256").update(text).digest("hex").slice(0, 28);
}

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
