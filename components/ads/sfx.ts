// Free sound effects made in the browser (no licence, no paid service), for any line of an ad.
import type { SfxName } from "@/lib/mixSettings";

const RATE = 48000;

function noise(ctx: BaseAudioContext, seconds: number) {
  const b = ctx.createBuffer(1, Math.ceil(seconds * RATE), RATE);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function tone(ctx: OfflineAudioContext, out: AudioNode, f: number, at: number, dur: number, peak: number, type: OscillatorType = "sine") {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0005, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
}

export async function makeSfx(name: SfxName): Promise<AudioBuffer | null> {
  if (name === "none") return null;
  const len = { whoosh: 1.2, ding: 2, doorbell: 2.2, phone: 2.6, applause: 3, impact: 1.5, pop: 0.4, cash: 1.6 }[name];
  const ctx = new OfflineAudioContext(2, Math.ceil(len * RATE), RATE);
  const out = ctx.createGain();
  out.connect(ctx.destination);
  switch (name) {
    case "whoosh": {
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx, len);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 2;
      bp.frequency.setValueAtTime(300, 0);
      bp.frequency.exponentialRampToValueAtTime(4000, len * 0.6);
      bp.frequency.exponentialRampToValueAtTime(800, len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.8, len * 0.55);
      g.gain.linearRampToValueAtTime(0, len);
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(-0.8, 0);
      pan.pan.linearRampToValueAtTime(0.8, len);
      s.connect(bp).connect(g).connect(pan).connect(out);
      s.start();
      break;
    }
    case "ding":
      for (const [f, a] of [[1320, 0.4], [2640, 0.12], [3960, 0.05]]) tone(ctx, out, f, 0, 1.9, a);
      break;
    case "doorbell":
      for (const [f, a] of [[659, 0.4], [1318, 0.08]]) tone(ctx, out, f, 0, 1, a);
      for (const [f, a] of [[523, 0.4], [1046, 0.08]]) tone(ctx, out, f, 0.55, 1.6, a);
      break;
    case "phone":
      for (const at of [0, 1.4])
        for (let k = 0; k < 20; k++) {
          tone(ctx, out, 440, at + k * 0.05, 0.05, 0.15, "square");
          tone(ctx, out, 480, at + k * 0.05, 0.05, 0.15, "square");
        }
      break;
    case "applause": {
      for (let k = 0; k < 220; k++) {
        const at = Math.random() * (len - 0.3);
        const s = ctx.createBufferSource();
        s.buffer = noise(ctx, 0.03);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 900 + Math.random() * 2200;
        const g = ctx.createGain();
        const env = Math.min(1, at / 0.4) * Math.min(1, (len - at) / 1.2);
        g.gain.value = 0.6 * env * (0.5 + Math.random() * 0.5);
        const p = ctx.createStereoPanner();
        p.pan.value = Math.random() * 1.6 - 0.8;
        s.connect(bp).connect(g).connect(p).connect(out);
        s.start(at);
      }
      break;
    }
    case "impact": {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(120, 0);
      o.frequency.exponentialRampToValueAtTime(40, 0.5);
      const g = ctx.createGain();
      g.gain.setValueAtTime(1, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 1.2);
      o.connect(g).connect(out);
      o.start();
      o.stop(1.3);
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx, 0.3);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2500;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.5, 0);
      ng.gain.exponentialRampToValueAtTime(0.001, 0.3);
      s.connect(lp).connect(ng).connect(out);
      s.start();
      break;
    }
    case "pop": {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(900, 0);
      o.frequency.exponentialRampToValueAtTime(200, 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.7, 0);
      g.gain.exponentialRampToValueAtTime(0.001, 0.12);
      o.connect(g).connect(out);
      o.start();
      o.stop(0.15);
      break;
    }
    case "cash": {
      for (let k = 0; k < 6; k++) {
        const s = ctx.createBufferSource();
        s.buffer = noise(ctx, 0.04);
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 3000;
        const g = ctx.createGain();
        g.gain.value = 0.4;
        s.connect(hp).connect(g).connect(out);
        s.start(k * 0.06);
      }
      for (const [f, a] of [[2093, 0.35], [4186, 0.1], [2637, 0.2]]) tone(ctx, out, f, 0.45, 1.1, a);
      break;
    }
  }
  return ctx.startRendering();
}

// Small synthetic rooms for the voice effects (exponentially decaying stereo noise).
export function impulse(ctx: BaseAudioContext, seconds: number, decay: number) {
  const n = Math.ceil(seconds * ctx.sampleRate);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay);
  }
  return b;
}
