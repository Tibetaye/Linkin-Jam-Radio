// Encodes the finished mix to MP3 off the main thread, so the page stays responsive and can show progress.
import { Mp3Encoder } from "@breezystack/lamejs";

type Job = { left: Float32Array; right: Float32Array; rate: number; kbps: number };

self.onmessage = (e: MessageEvent<Job>) => {
  const { left, right, rate, kbps } = e.data;
  const toInt = (ch: Float32Array) => {
    const out = new Int16Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(ch[i] * 32767)));
    return out;
  };
  const l = toInt(left);
  const r = toInt(right);
  const enc = new Mp3Encoder(2, rate, kbps);
  const parts: Uint8Array[] = [];
  const step = 1152 * 40;
  for (let i = 0; i < l.length; i += step) {
    const c = enc.encodeBuffer(l.subarray(i, i + step), r.subarray(i, i + step));
    if (c.length) parts.push(new Uint8Array(c));
    (self as unknown as Worker).postMessage({ progress: Math.min(1, (i + step) / l.length) });
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  (self as unknown as Worker).postMessage({ done: parts });
};
