// Prepares what the production director listens to: each line as a small MP3 with measured
// numbers (length, peak, loudness, room noise, speed), and the rendered mix.
import { SYLLABLES_PER_SECOND, syllables } from "@/lib/adLength";
import type { MixSettings } from "@/lib/mixSettings";
import { encodeListenMp3, measureLufs } from "../mixer";
import { renderMix, type Prep } from "../engine";

function lineStats(b: AudioBuffer, text: string) {
  const d = b.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const win = Math.floor(b.sampleRate * 0.05);
  const rms: number[] = [];
  for (let s = 0; s + win <= d.length; s += win) {
    let p = 0;
    for (let i = s; i < s + win; i++) p += d[i] * d[i];
    rms.push(10 * Math.log10(Math.max(p / win, 1e-12)));
  }
  rms.sort((a, b) => a - b);
  const noise = rms.length ? rms[Math.floor(rms.length * 0.1)] : -90;
  const sps = syllables(text) / Math.max(0.5, b.duration);
  return { peakDb: 20 * Math.log10(Math.max(peak, 1e-6)), noise, sps };
}

export async function directorForm(opts: {
  scope: "all" | number;
  prep: Prep;
  lines: { text: string }[];
  settings: MixSettings;
  keys: Record<number, string>;
}) {
  const fd = new FormData();
  fd.set("scope", String(opts.scope));
  const stats: Record<string, string> = {};
  const idx = opts.scope === "all" ? opts.lines.map((_, i) => i) : [opts.scope];
  for (const i of idx) {
    const b = opts.prep.voices[i];
    if (!b) continue;
    const st = lineStats(b, opts.lines[i].text);
    const lufs = await measureLufs(b);
    stats[`line_${i}`] = `length ${b.duration.toFixed(1)} s; peak ${st.peakDb.toFixed(1)} dBFS; loudness ${lufs.toFixed(1)} LUFS; room noise about ${st.noise.toFixed(0)} dB; speed ${st.sps.toFixed(1)} syllables a second (radio norm 4.6)`;
    fd.set(`line_${i}`, new File([await encodeListenMp3(b)], `line-${i + 1}.mp3`, { type: "audio/mpeg" }));
  }
  if (opts.scope === "all") {
    const r = await renderMix(opts.prep, opts.settings);
    stats.mix = `length ${opts.prep.total.toFixed(1)} s (limit 60); loudness ${r.lufs.toFixed(1)} LUFS (target ${opts.settings.master.loudness}); peak ${r.peakDb.toFixed(1)} dBFS; music ducks ${opts.settings.music.duckDb} dB under the voices`;
    fd.set("mix", new File([await encodeListenMp3(r.buffer, 64)], "mix.mp3", { type: "audio/mpeg" }));
  }
  fd.set("stats", JSON.stringify(stats));
  fd.set("keys", JSON.stringify(opts.keys));
  return fd;
}

export const SPS = SYLLABLES_PER_SECOND;
