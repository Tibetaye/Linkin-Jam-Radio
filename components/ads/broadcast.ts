// Broadcast master to EBU R128: integrated loudness (-23 LUFS broadcast, or -16 / -14), true peak (-1 or -2 dBTP),
// loudness range kept under 8 LU, 48 kHz stereo; delivered as a 24-bit WAV master and an MP3 at 320 kbps.
// Measurements follow ITU-R BS.1770-4 (loudness and 4x-oversampled true peak) and EBU Tech 3342 (loudness range).
import { RATE, db, encodeMp3, kCoefficients, measureLufs } from "./mixer";

export type MasterTarget = { lufs: -23 | -16 | -14; truePeak: -1 | -2 };
export type MasterReport = { lufs: number; truePeak: number; lra: number; seconds: number; lraBefore: number };

// ---------- measuring ----------

// K-weighted power per sample, summed over channels.
function kPower(buf: AudioBuffer): Float32Array {
  const n = buf.length;
  const sq = new Float32Array(n);
  const [pre, rlb] = kCoefficients(buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let i = 0; i < n; i++) {
      const x = d[i];
      const y = pre.b[0] * x + pre.b[1] * x1 + pre.b[2] * x2 - pre.a[0] * y1 - pre.a[1] * y2;
      x2 = x1; x1 = x;
      const z = y - 2 * y1 + y2 - rlb.a[0] * z1 - rlb.a[1] * z2;
      y2 = y1; y1 = y;
      z2 = z1; z1 = z;
      sq[i] += z * z;
    }
  }
  return sq;
}

const L = (p: number) => -0.691 + 10 * Math.log10(p);

// Short-term loudness (3 s window) every 100 ms; returns the window centres (in samples) and values.
function shortTerm(buf: AudioBuffer) {
  const sq = kPower(buf);
  const fs = buf.sampleRate;
  const pref = new Float64Array(sq.length + 1);
  for (let i = 0; i < sq.length; i++) pref[i + 1] = pref[i] + sq[i];
  const win = Math.min(sq.length, Math.round(3 * fs));
  const hop = Math.round(0.1 * fs);
  const at: number[] = [];
  const st: number[] = [];
  for (let s = 0; s + win <= sq.length; s += hop) {
    at.push(s + win / 2);
    const p = (pref[s + win] - pref[s]) / win;
    st.push(p > 0 ? L(p) : -120);
  }
  return { at, st };
}

// EBU Tech 3342 loudness range: 10th to 95th percentile of the gated short-term loudness.
export function loudnessRange(buf: AudioBuffer): number {
  const { st } = shortTerm(buf);
  const abs = st.filter((v) => v > -70);
  if (abs.length < 2) return 0;
  const mean = L(abs.reduce((s, v) => s + Math.pow(10, (v + 0.691) / 10), 0) / abs.length);
  const g = abs.filter((v) => v > mean - 20).sort((a, b) => a - b);
  if (g.length < 2) return 0;
  const q = (f: number) => g[Math.min(g.length - 1, Math.max(0, Math.round(f * (g.length - 1))))];
  return q(0.95) - q(0.1);
}

// 4x oversampling interpolator (windowed sinc, 48 taps), as BS.1770-4 Annex 2 describes for true peak.
const TAPS = 12; // per phase
const PHASES = [1, 2, 3].map((ph) => {
  const t = ph / 4;
  const h: number[] = [];
  for (let k = -TAPS / 2 + 1; k <= TAPS / 2; k++) {
    const x = k - t; // offset from the interpolated point
    const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const w = 0.5 + 0.5 * Math.cos((Math.PI * x) / (TAPS / 2 + 1)); // Hann
    h.push(sinc * w);
  }
  const sum = h.reduce((a, b) => a + b, 0);
  return h.map((v) => v / sum);
});

// The highest value between sample i and i+1, including the 3 points in between, across channels.
// Only samples near loud ones (within 6 dB of the floor) are oversampled: quiet passages cannot reach the ceiling.
function truePeakEnvelope(buf: AudioBuffer, floor = 0): Float32Array {
  const n = buf.length;
  const env = new Float32Array(n);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      let m = Math.abs(d[i]);
      let near = m;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 3); j++) near = Math.max(near, Math.abs(d[j]));
      if (near < floor) {
        if (m > env[i]) env[i] = m;
        continue;
      }
      for (const h of PHASES) {
        let v = 0;
        for (let k = 0; k < TAPS; k++) {
          const j = i + k - TAPS / 2 + 1;
          if (j >= 0 && j < n) v += h[k] * d[j];
        }
        if (Math.abs(v) > m) m = Math.abs(v);
      }
      if (m > env[i]) env[i] = m;
    }
  }
  return env;
}

export function truePeakDb(buf: AudioBuffer): number {
  let sp = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > sp) sp = Math.abs(d[i]);
  }
  const env = truePeakEnvelope(buf, sp * 0.5);
  let m = 0;
  for (let i = 0; i < env.length; i++) if (env[i] > m) m = env[i];
  return 20 * Math.log10(Math.max(m, 1e-9));
}

// ---------- processing ----------

function scale(buf: AudioBuffer, k: number) {
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= k;
  }
}

// True-peak look-ahead limiter: smooth gain so the oversampled peaks stay under the ceiling.
function limitTruePeak(buf: AudioBuffer, ceiling: number) {
  const env = truePeakEnvelope(buf, ceiling * 0.5);
  const n = buf.length;
  const need = new Float32Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    need[i] = env[i] > ceiling ? ceiling / env[i] : 1;
    if (need[i] < 1) any = true;
  }
  if (!any) return;
  const look = Math.floor(buf.sampleRate * 0.005);
  const release = Math.exp(-1 / (buf.sampleRate * 0.1));
  const gain = new Float32Array(n);
  const q = new Int32Array(n);
  let head = 0, tail = 0;
  for (let j = n - 1, i = n - 1; i >= 0; i--) {
    for (; j >= i; j--) {
      while (tail > head && need[q[tail - 1]] >= need[j]) tail--;
      q[tail++] = j;
    }
    while (q[head] >= i + look) head++;
    gain[i] = need[q[head]];
  }
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = gain[i] < g ? gain[i] : gain[i] - (gain[i] - g) * release;
    for (const d of chans) d[i] *= g;
  }
}

// Slow levelling (like a broadcast leveller): brings loud and quiet passages closer together until the
// loudness range is about 7 LU. Silence and quiet tails below the gate are left alone.
function level(buf: AudioBuffer, lra: number, integrated: number) {
  const k = Math.min(0.85, 1 - 6.5 / lra);
  const { at, st } = shortTerm(buf);
  if (at.length < 2) return;
  const gate = integrated - 20;
  const gdb = st.map((v) => (v > gate ? Math.max(-8, Math.min(6, (integrated - v) * k)) : 0));
  const n = buf.length;
  const curve = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    while (p < at.length - 2 && at[p + 1] < i) p++;
    const t = Math.max(0, Math.min(1, (i - at[p]) / (at[p + 1] - at[p])));
    curve[i] = gdb[p] + (gdb[p + 1] - gdb[p]) * t;
  }
  // smooth both ways (about 0.4 s) so the levelling never pumps
  const a = Math.exp(-1 / (buf.sampleRate * 0.4));
  for (let i = 1; i < n; i++) curve[i] = curve[i] + (curve[i - 1] - curve[i]) * a;
  for (let i = n - 2; i >= 0; i--) curve[i] = curve[i] + (curve[i + 1] - curve[i]) * a;
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] *= db(curve[i]);
  }
}

// Any audio to 48 kHz stereo (a copy, so the original is untouched).
async function to48kStereo(src: AudioBuffer): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(src.duration * RATE), RATE);
  const s = ctx.createBufferSource();
  s.buffer = src;
  s.connect(ctx.destination);
  s.start();
  return ctx.startRendering();
}

const tick = () => new Promise((r) => setTimeout(r, 20));

export async function broadcastMaster(src: AudioBuffer, target: MasterTarget, onStep: (s: string) => void = () => {}) {
  onStep("Converting to 48 kHz stereo…");
  await tick();
  const buf = await to48kStereo(src);
  onStep("Measuring loudness and loudness range…");
  await tick();
  let integrated = await measureLufs(buf);
  if (integrated <= -70) throw new Error("This audio is silent.");
  const lraBefore = loudnessRange(buf);
  let lra = lraBefore;
  for (let round = 0; round < 2 && lra > 8; round++) {
    onStep(`Levelling: loudness range ${lra.toFixed(1)} LU, bringing it under 8 LU…`);
    await tick();
    level(buf, lra, integrated);
    integrated = await measureLufs(buf);
    lra = loudnessRange(buf);
  }
  const ceiling = db(target.truePeak - 0.1);
  for (let pass = 0; pass < 3; pass++) {
    onStep(`Setting loudness to ${target.lufs} LUFS and true peak under ${target.truePeak} dBTP…`);
    await tick();
    scale(buf, db(target.lufs - (await measureLufs(buf))));
    limitTruePeak(buf, ceiling);
    let added = 0;
    for (let round = 0; round < 4; round++) {
      const short = target.lufs - (await measureLufs(buf));
      if (Math.abs(short) < 0.2 || added >= 6) break;
      const step = Math.min(short, 6 - added);
      added += Math.max(0, step);
      scale(buf, db(step));
      limitTruePeak(buf, ceiling);
    }
    // Limiting can widen the loudness range again on loud targets: level once more and repeat.
    lra = loudnessRange(buf);
    if (lra <= 7.9) break;
    onStep(`Levelling: loudness range ${lra.toFixed(1)} LU, bringing it under 8 LU…`);
    await tick();
    level(buf, lra, await measureLufs(buf));
  }
  // final safety: true peak must be under the ceiling
  for (let round = 0; round < 3; round++) {
    const tp = truePeakDb(buf);
    if (tp <= target.truePeak - 0.05) break;
    limitTruePeak(buf, db(target.truePeak - 0.2 - (tp - target.truePeak)));
  }
  onStep("Checking the result…");
  await tick();
  const report: MasterReport = { lufs: await measureLufs(buf), truePeak: truePeakDb(buf), lra: loudnessRange(buf), seconds: buf.duration, lraBefore };
  return { buffer: buf, report };
}

// 24-bit PCM WAV with a little TPDF dither.
export function encodeWav24(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const n = buf.length;
  const data = n * ch * 3;
  const out = new ArrayBuffer(44 + data);
  const v = new DataView(out);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + data, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 3, true); v.setUint16(32, ch * 3, true); v.setUint16(34, 24, true);
  str(36, "data"); v.setUint32(40, data, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  const max = 8388607;
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const dither = (Math.random() - Math.random()) / max;
      let s = Math.round((chans[c][i] + dither) * max);
      s = Math.max(-max - 1, Math.min(max, s));
      v.setUint8(o, s & 255); v.setUint8(o + 1, (s >> 8) & 255); v.setUint8(o + 2, (s >> 16) & 255);
      o += 3;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

export async function makeMasterFiles(src: AudioBuffer, target: MasterTarget, onStep: (s: string) => void = () => {}) {
  const { buffer, report } = await broadcastMaster(src, target, onStep);
  onStep("Writing the 24-bit WAV master…");
  await tick();
  const wav = encodeWav24(buffer);
  // MP3 coding can push peaks up a few tenths of a dB: check the decoded MP3 and give it extra headroom if needed.
  let copy = buffer;
  let mp3 = await encodeMp3(copy, (f) => onStep(`Making the MP3 320 kbps: ${Math.round(f * 100)}%`), 320);
  for (let round = 0; round < 3; round++) {
    const ctx = new OfflineAudioContext(2, 1, RATE);
    const decoded = await ctx.decodeAudioData(await mp3.arrayBuffer());
    // decoders differ by a tenth or two, so the MP3 keeps 0.2 dB in hand
    const over = truePeakDb(decoded) - (target.truePeak - 0.2);
    if (over <= 0) break;
    onStep("Adding a little headroom to the MP3 copy…");
    if (copy === buffer) {
      copy = new AudioBuffer({ numberOfChannels: 2, length: buffer.length, sampleRate: RATE });
      for (let c = 0; c < 2; c++) copy.copyToChannel(buffer.getChannelData(c), c);
    }
    limitTruePeak(copy, db(target.truePeak - 0.1 - over - 0.15));
    mp3 = await encodeMp3(copy, (f) => onStep(`Making the MP3 320 kbps: ${Math.round(f * 100)}%`), 320);
  }
  return { wav, mp3, report };
}
