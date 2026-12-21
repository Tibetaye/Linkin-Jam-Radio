"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { produceEffectsAndMusic, productionManifest, produceVoices } from "@/app/(app)/ads/actions";
import { LOUDNESS_LABEL, RATE, encodeMp3, mixAd, type LoudnessTarget } from "./mixer";

// One button: make the voices, effects and music, mix them like a radio ad to 60 seconds or less, and save the MP3.
export function Producer({ scriptId, hasMix }: { scriptId: string; hasMix: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loudness, setLoudness] = useState<LoudnessTarget>(-23);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setStatus("1 of 4 · Preparing the voices…");
      const v = await produceVoices(scriptId);
      if (!v.ok) throw new Error(v.error);
      setStatus("2 of 4 · Preparing the sound effects and music…");
      const e = await produceEffectsAndMusic(scriptId);
      if (!e.ok) throw new Error(e.error);
      setStatus("3 of 4 · Mixing: voice EQ and compression, music ducking, loudness…");
      const m = await productionManifest(scriptId);
      const decoder = new OfflineAudioContext(2, RATE, RATE);
      const load = async (url: string) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
        return decoder.decodeAudioData(await res.arrayBuffer());
      };
      const voices = await Promise.all(m.lines.map(load));
      const effects = await Promise.all(m.sfx.map((u) => (u ? load(u) : Promise.resolve(null))));
      const music = m.music ? await load(m.music) : null;
      const { buffer, seconds, lufs } = await mixAd({ voices, effects, music, mood: m.mood, loudness });
      const blob = await encodeMp3(buffer);
      setStatus("4 of 4 · Saving…");
      const res = await fetch(`/api/ads/audio/${scriptId}`, {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "x-duration-ms": String(Math.round(seconds * 1000)) },
        body: blob,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Saving failed (${res.status})`);
      setStatus(`Done: ${seconds.toFixed(1)} seconds, ${lufs.toFixed(1)} LUFS, ready for air.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus(null);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <label className="block max-w-sm">
        <span className="label">Loudness</span>
        <select className="input" value={loudness} onChange={(e) => setLoudness(Number(e.target.value) as LoudnessTarget)} disabled={busy}>
          {([-23, -16] as LoudnessTarget[]).map((l) => <option key={l} value={l}>{LOUDNESS_LABEL[l]}</option>)}
        </select>
      </label>
      <button type="button" className="btn px-6 py-3 text-base" onClick={run} disabled={busy}>
        {busy ? "Producing…" : hasMix ? "Produce the ad again" : "Produce the 1-minute ad"}
      </button>
      {status && <p className="text-sm text-slate-600">{status}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
