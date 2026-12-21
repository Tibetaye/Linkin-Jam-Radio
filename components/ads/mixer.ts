// Radio-ad mixing engine, run in the browser (free, no server time).
//
// It follows standard broadcast practice for a voice-over-music spot:
// 1. Timing: music intro (about 2 s), the voices, a musical ending (about 3 s); the whole spot
//    fills the minute but never goes over 60 s. Silence at the ends of each line is trimmed.
// 2. Voice chain: high-pass at 90 Hz (removes rumble and handling noise), a small cut around
//    250 Hz (muddiness), a presence lift around 3.2 kHz (intelligibility), a gentle air shelf,
//    then a 3.5:1 compressor so every word sits at an even level.
// 3. Music chain: high-pass at 40 Hz and a dip around 2.5 kHz, which carves room for the voice
//    in the range the ear uses most for speech.
// 4. Ducking: the music follows the voices automatically (sidechain style): full level for the
//    intro and ending, about 16–18 dB under the voice while anyone speaks, and slightly up in
//    longer pauses. Levels are set from the measured loudness of the voice and the music, not
//    fixed numbers, so any track or recording sits right.
// 5. Master: a light glue compressor, then loudness normalisation measured in LUFS
//    (ITU-R BS.1770 K-weighting with gating) to the chosen target, and a peak limiter so
//    nothing goes above -1 dBFS.
// 6. Export: 48 kHz stereo MP3 at 192 kbps (broadcast sample rate).

export const RATE = 48000;
export const LIMIT = 60;
const TARGET_TOTAL = 59.5; // aim just under the minute
const MAX_SPEEDUP = 1.08; // beyond this the voices start to sound unnatural
export const CEILING_DB = -1; // peak ceiling

export type LoudnessTarget = -23 | -16;
export const LOUDNESS_LABEL: Record<LoudnessTarget, string> = {
  [-23]: "Radio station (EBU R128, −23 LUFS)",
  [-16]: "Phone, WhatsApp and online (−16 LUFS)",
};

export const db = (x: number) => Math.pow(10, x / 20);

// ---------- helpers ----------

// Cut the quiet at the start and end of a line (recordings usually have some), keeping a short breath.
export function trimSilence(ctx: BaseAudioContext, b: AudioBuffer): AudioBuffer {
  const data = b.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
  const threshold = Math.max(0.01, peak * 0.06);
  const win = Math.floor(b.sampleRate * 0.02);
  const loud = (i: number) => {
    let m = 0;
    for (let j = i; j < Math.min(data.length, i + win); j++) m = Math.max(m, Math.abs(data[j]));
    return m > threshold;
  };
  let start = 0;
  while (start < data.length && !loud(start)) start += win;
  let end = data.length - win;
  while (end > start && !loud(end)) end -= win;
  const pad = Math.floor(b.sampleRate * 0.08);
  start = Math.max(0, start - pad);
  end = Math.min(data.length, end + win + pad);
  if (end - start < b.sampleRate * 0.2 || (start === 0 && end === data.length)) return b;
  const out = ctx.createBuffer(b.numberOfChannels, end - start, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(start, end), c);
  return out;
}

// Integrated loudness in LUFS (ITU-R BS.1770-4: K-weighting, 400 ms blocks, absolute and relative gates).
// Computed directly in JavaScript (one pass, no extra audio rendering), so it is quick on phones.
function kCoefficients(fs: number) {
  // BS.1770 filters re-derived for the sample rate (equal to the published 48 kHz values at 48 kHz).
  const G = 3.999843853973347;
  let f0 = 1681.974450955533, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const pre = { b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0], a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const rlb = { b: [1, -2, 1], a: [(2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
  return [pre, rlb];
}

export async function measureLufs(buf: AudioBuffer, from = 0, to = buf.duration): Promise<number> {
  const fs = buf.sampleRate;
  const s0 = Math.max(0, Math.floor(from * fs));
  const s1 = Math.min(buf.length, Math.ceil(to * fs));
  const n = s1 - s0;
  if (n <= 0) return -70;
  const [pre, rlb] = kCoefficients(fs);
  const sq = new Float32Array(n); // K-weighted power, summed over channels
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let i = 0; i < n; i++) {
      const x = d[s0 + i];
      const y = pre.b[0] * x + pre.b[1] * x1 + pre.b[2] * x2 - pre.a[0] * y1 - pre.a[1] * y2;
      x2 = x1; x1 = x; 
      const z = y - 2 * y1 + y2 - rlb.a[0] * z1 - rlb.a[1] * z2;
      y2 = y1; y1 = y;
      z2 = z1; z1 = z;
      sq[i] += z * z;
    }
  }
  const block = Math.floor(0.4 * fs);
  const hop = Math.floor(0.1 * fs);
  // prefix sums for the 400 ms blocks
  const pref = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + sq[i];
  const powers: number[] = [];
  for (let s = 0; s + block <= n; s += hop) powers.push((pref[s + block] - pref[s]) / block);
  if (!powers.length && n > 0) powers.push(pref[n] / n);
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const abs = powers.filter((p) => p > 0 && lufs(p) > -70);
  if (!abs.length) return -70;
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const rel = lufs(mean(abs)) - 10;
  const gated = abs.filter((p) => lufs(p) > rel);
  return lufs(mean(gated.length ? gated : abs));
}

// Look-ahead peak limiter: smooth gain reduction so no sample exceeds the ceiling (one pass, quick on phones).
export function limit(buf: AudioBuffer, ceiling: number) {
  const n = buf.length;
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  const need = new Float32Array(n);
  let any = false;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (const d of chans) m = Math.max(m, Math.abs(d[i]));
    need[i] = m > ceiling ? ceiling / m : 1;
    if (need[i] < 1) any = true;
  }
  if (!any) return;
  const look = Math.floor(buf.sampleRate * 0.005);
  const release = Math.exp(-1 / (buf.sampleRate * 0.08));
  // minimum of need[i .. i+look) with a monotonic queue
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
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = gain[i] < g ? gain[i] : gain[i] - (gain[i] - g) * release;
    for (const d of chans) d[i] *= g;
  }
}

// Built-in music bed, used when no track was made or uploaded, so every ad has music.
// A four-chord loop with bass and a soft beat, made in the browser (free, no licence needed).
export async function builtInMusic(seconds: number, mood: string): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const bpm = ({ upbeat: 112, festive: 120, dramatic: 84, calm: 76, traditional: 100, warm: 92 } as Record<string, number>)[mood] ?? 96;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const chords = mood === "dramatic" || mood === "calm"
    ? [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]]
    : [[48, 52, 55], [43, 47, 50], [45, 48, 52], [41, 45, 48]];
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const master = ctx.createGain();
  master.gain.value = 0.7;
  master.connect(ctx.destination);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 2200;
  const panL = ctx.createStereoPanner();
  panL.pan.value = -0.4;
  const panR = ctx.createStereoPanner();
  panR.pan.value = 0.4;
  lp.connect(master);
  for (let t = 0, i = 0; t < seconds; t += bar, i++) {
    const chord = chords[i % chords.length];
    [...chord, chord[0] + 12].forEach((n, v) => {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = hz(n + 12);
      o.detune.value = v % 2 ? 6 : -6;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.3);
      g.gain.setValueAtTime(0.08, t + bar - 0.3);
      g.gain.linearRampToValueAtTime(0, t + bar);
      o.connect(g).connect(v % 2 ? panL : panR).connect(lp);
      o.start(t);
      o.stop(t + bar + 0.05);
    });
    for (const k of [0, 2]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(chord[0] - 12);
      const g = ctx.createGain();
      const s0 = t + k * beat;
      g.gain.setValueAtTime(0.25, s0);
      g.gain.exponentialRampToValueAtTime(0.001, s0 + beat * 1.8);
      o.connect(g).connect(master);
      o.start(s0);
      o.stop(s0 + beat * 2);
    }
  }
  const noise = ctx.createBuffer(1, Math.floor(RATE * 0.05), RATE);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
  for (let t = 0; t < seconds; t += beat) {
    const k = ctx.createOscillator();
    k.frequency.setValueAtTime(110, t);
    k.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(0.35, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    k.connect(kg).connect(master);
    k.start(t);
    k.stop(t + 0.2);
    const sh = ctx.createBufferSource();
    sh.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 6000;
    const sg = ctx.createGain();
    sg.gain.value = 0.1;
    sh.connect(hp).connect(sg).connect(master);
    sh.start(t + beat / 2);
  }
  return ctx.startRendering();
}

// ---------- timing ----------

export type Plan = { lead: number; gap: number; tail: number; rate: number; total: number };

// Fit the voices into the minute: tighten when long, let the music breathe when short.
export function planTiming(lineSeconds: number[]): Plan {
  const speech = lineSeconds.reduce((a, b) => a + b, 0);
  const gaps = Math.max(0, lineSeconds.length - 1);
  const total = (p: Omit<Plan, "total">) => p.lead + speech / p.rate + p.gap * gaps + p.tail;
  let p = { lead: 2, gap: 0.35, tail: 3, rate: 1 };
  if (total(p) > TARGET_TOTAL) {
    for (const t of [{ lead: 1.5, gap: 0.25, tail: 2.2 }, { lead: 1, gap: 0.15, tail: 1.5 }]) {
      p = { ...t, rate: 1 };
      if (total(p) <= TARGET_TOTAL) break;
    }
    if (total(p) > TARGET_TOTAL) {
      p.rate = Math.min(MAX_SPEEDUP, speech / (TARGET_TOTAL - p.lead - p.tail - p.gap * gaps));
    }
  } else {
    // Short: spread the spare time over longer pauses, a longer intro and a fuller ending.
    let spare = TARGET_TOTAL - total(p);
    const addGap = Math.min(spare * 0.4, (0.7 - p.gap) * gaps);
    p.gap += gaps ? addGap / gaps : 0;
    spare -= addGap;
    const addLead = Math.min(spare * 0.35, 2);
    p.lead += addLead;
    spare -= addLead;
    p.tail += Math.min(spare, 7);
  }
  return { ...p, total: Math.min(LIMIT, total(p)) };
}

export function overBy(lineSeconds: number[]) {
  const p = planTiming(lineSeconds);
  const speech = lineSeconds.reduce((a, b) => a + b, 0);
  return p.lead + speech / p.rate + p.gap * Math.max(0, lineSeconds.length - 1) + p.tail - LIMIT;
}

// ---------- the mix: see engine.ts ----------

// 48 kHz stereo MP3 at 192 kbps. Runs in a background worker (with progress); falls back to the page if workers are unavailable.
export async function encodeMp3(buf: AudioBuffer, onProgress?: (f: number) => void): Promise<Blob> {
  const left = buf.getChannelData(0).slice();
  const right = (buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)).slice();
  try {
    const worker = new Worker(new URL("./mp3.worker.ts", import.meta.url), { type: "module" });
    const parts = await new Promise<Uint8Array[]>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<{ progress?: number; done?: Uint8Array[] }>) => {
        if (e.data.done) resolve(e.data.done);
        else if (e.data.progress !== undefined) onProgress?.(e.data.progress);
      };
      worker.onerror = (e) => reject(e);
      worker.postMessage({ left, right, rate: buf.sampleRate, kbps: 192 }, [left.buffer, right.buffer]);
    }).finally(() => worker.terminate());
    return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
  } catch {
    return encodeMp3Here(buf, onProgress);
  }
}

async function encodeMp3Here(buf: AudioBuffer, onProgress?: (f: number) => void): Promise<Blob> {
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const left = buf.getChannelData(0);
  const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : left;
  const toInt = (ch: Float32Array) => {
    const out = new Int16Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(ch[i] * 32767)));
    return out;
  };
  const l = toInt(left);
  const r = toInt(right);
  const enc = new Mp3Encoder(2, buf.sampleRate, 192);
  const parts: BlobPart[] = [];
  const step = 1152 * 40;
  for (let i = 0; i < l.length; i += step) {
    const chunk = enc.encodeBuffer(l.subarray(i, i + step), r.subarray(i, i + step));
    if (chunk.length) parts.push(new Uint8Array(chunk));
    onProgress?.(Math.min(1, (i + step) / l.length));
    await new Promise((res) => setTimeout(res, 0)); // let the page update
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}

// Small mono MP3 for the production director to listen to (22 kHz, 48 kbps).
export async function encodeListenMp3(buf: AudioBuffer, kbps = 48): Promise<Blob> {
  const rate = 22050;
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * rate)), rate);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  const mono = (await ctx.startRendering()).getChannelData(0);
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const enc = new Mp3Encoder(1, rate, kbps);
  const pcm = new Int16Array(mono.length);
  for (let i = 0; i < mono.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(mono[i] * 32767)));
  const parts: BlobPart[] = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    const c = enc.encodeBuffer(pcm.subarray(i, i + 1152));
    if (c.length) parts.push(new Uint8Array(c));
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return new Blob(parts, { type: "audio/mpeg" });
}
