"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  chooseTake,
  deleteTake,
  listTakes,
  produceEffectsAndMusic,
  productionManifest,
  produceVoices,
  saveMixSettings,
  saveRecordedLine,
  setStudioMusic,
  type TakeInfo,
} from "@/app/(app)/ads/actions";
import type { MixSettings } from "@/lib/mixSettings";
import { SYLLABLES_PER_SECOND, syllables } from "@/lib/adLength";
import { RATE, builtInMusic, db, encodeMp3 } from "../mixer";
import { buildGraph, meterDb, prepareMix, renderMix, type Graph, type Prep } from "../engine";
import { BroadcastMaster } from "../BroadcastMaster";
import { WaveEditorPanel } from "../WaveEditor";
import { Booth, type BoothPhase } from "./Booth";
import { Console } from "./Console";
import { Timeline, fmt } from "./Timeline";
import { DirectorPanel } from "./DirectorPanel";
import { directorForm } from "./directorClient";
import type { SavedNotes } from "@/lib/ai/director";

type Line = { speaker: string; text: string; cue: string; sfx?: string };
type Manifest = Awaited<ReturnType<typeof productionManifest>>;

export function Studio({
  scriptId,
  lines,
  initialSettings,
  initialHas,
  musicChoice,
  tracks,
  tts,
  eleven,
  exported,
  downloadName,
  initialNotes,
  directorOn,
}: {
  scriptId: string;
  lines: Line[];
  initialSettings: MixSettings;
  initialHas: boolean[];
  musicChoice: string;
  tracks: { id: string; name: string; mood: string }[];
  tts: boolean;
  eleven: boolean;
  exported: { seconds: number; at: number; edited?: boolean } | null;
  downloadName: string;
  initialNotes: SavedNotes | null;
  directorOn: boolean;
}) {
  const router = useRouter();
  const speakers = lines.map((l) => l.speaker);
  const [settings, setSettings] = useState(initialSettings);
  const [has, setHas] = useState(initialHas);
  const [takes, setTakes] = useState<TakeInfo[]>([]);
  const [prep, setPrep] = useState<Prep | null>(null);
  const [music, setMusic] = useState(musicChoice);
  const [status, setStatus] = useState<string | null>("Loading the studio…");
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [analysis, setAnalysis] = useState<{ lufs: number; peakDb: number; rawLufs: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [line, setLine] = useState(() => Math.max(0, initialHas.findIndex((h) => !h)));
  const [phase, setPhase] = useState<BoothPhase>("idle");
  const [count, setCount] = useState(3);
  const [elapsed, setElapsed] = useState(0);
  const [noise, setNoise] = useState<number | null>(null);
  const [busyTake, setBusyTake] = useState<string | null>(null);
  const [notes, setNotes] = useState<SavedNotes | null>(initialNotes);
  const [directing, setDirecting] = useState<string | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const clockRef = useRef<{ when: number; from: number } | null>(null);
  const prepRef = useRef<Prep | null>(null);
  const settingsRef = useRef(settings);
  const analysisRef = useRef(analysis);
  const buffers = useRef(new Map<string, AudioBuffer>());
  const meters = useRef<Record<string, HTMLDivElement | null>>({});
  const micRef = useRef<HTMLDivElement | null>(null);
  const micTextRef = useRef<HTMLSpanElement | null>(null);
  const micAnalyser = useRef<AnalyserNode | null>(null);
  const micStream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recStart = useRef(0);
  const cancelCount = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const analyseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lineVersion = useRef<number[]>(lines.map(() => 0));
  settingsRef.current = settings;
  analysisRef.current = analysis;

  const ensureCtx = () => {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    return ctxRef.current;
  };

  // ---------- loading and preparing the mix ----------

  const decode = useCallback(async (key: string, url: string) => {
    const hit = buffers.current.get(key);
    if (hit) return hit;
    const what = key.startsWith("line:") ? `line ${Number(key.split(":")[1]) + 1}` : key.startsWith("music") ? "the music" : "a sound effect";
    const timeout = <T,>(p: Promise<T>, ms: number) =>
      Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`Loading ${what} is taking too long. Check the connection and reload the page.`)), ms))]);
    const res = await timeout(fetch(url), 45_000);
    if (!res.ok) throw new Error(`Could not load ${what} (${res.status})`);
    const bytes = await timeout(res.arrayBuffer(), 45_000);
    const b = await timeout(new OfflineAudioContext(2, RATE, RATE).decodeAudioData(bytes), 20_000).catch((e) => {
      throw e instanceof Error && e.message.startsWith("Loading") ? e : new Error(`This phone could not play the recording of ${what}. Record it again here.`);
    });
    buffers.current.set(key, b);
    return b;
  }, []);

  const analyse = useCallback(async (p: Prep, s: MixSettings) => {
    try {
      const r = await renderMix(p, s, { measureOnly: true });
      setAnalysis({ lufs: r.lufs, peakDb: r.peakDb, rawLufs: r.rawLufs });
    } catch {
      /* the readout is optional */
    }
  }, []);

  const rebuild = useCallback(async (): Promise<Prep> => {
    const m: Manifest = await productionManifest(scriptId);
    setHas(m.has);
    let done = 0;
    const want = m.has.filter(Boolean).length;
    const voices = await Promise.all(
      m.lines.map(async (url, i) => {
        if (!m.has[i]) return null;
        const b = await decode(`line:${i}:${lineVersion.current[i]}`, url);
        done++;
        if (!prepRef.current) setStatus(`Loading the recordings: ${done} of ${want}…`);
        return b;
      }),
    );
    const effects = await Promise.all(m.sfx.map((u, i) => (u ? decode(`sfx:${i}:${u.split("?")[0]}`, u) : Promise.resolve(null))));
    let musicBuf: AudioBuffer | null = null;
    if (m.music) musicBuf = await decode(`music:${m.music.split("?")[0]}`, m.music);
    else {
      musicBuf = buffers.current.get(`builtin:${m.mood}`) ?? (await builtInMusic(61, m.mood));
      buffers.current.set(`builtin:${m.mood}`, musicBuf);
    }
    if (!prepRef.current) setStatus("Levelling the voices and placing them in the minute…");
    const p = await prepareMix({
      voices,
      estSeconds: lines.map((l) => syllables(l.text) / SYLLABLES_PER_SECOND),
      speakers: m.speakers,
      effects,
      music: musicBuf,
      mood: m.mood,
    });
    prepRef.current = p;
    setPrep(p);
    return p;
  }, [scriptId, lines, decode]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const takesP = listTakes(scriptId).then((t) => alive && setTakes(t));
        // picks one of your tracks by mood (free); only needed while no track is chosen
        if (!eleven && musicChoice === "auto") await produceEffectsAndMusic(scriptId);
        const p = await rebuild();
        await takesP;
        if (!alive) return;
        setStatus(null);
        await analyse(p, settingsRef.current);
      } catch (e) {
        if (alive) {
          setError(e instanceof Error ? e.message : String(e));
          setStatus(null);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // load once per ad; later changes rebuild only what changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scriptId]);

  // ---------- playback ----------

  const currentPos = useCallback(() => {
    const c = clockRef.current;
    const ctx = ctxRef.current;
    if (!c || !ctx) return position;
    return c.from + (ctx.currentTime - c.when);
  }, [position]);

  const stopPlayback = useCallback((resetTo?: number) => {
    graphRef.current?.stop();
    graphRef.current = null;
    if (clockRef.current && ctxRef.current) {
      setPosition(resetTo ?? Math.min(prepRef.current?.total ?? 0, currentPos()));
    } else if (resetTo !== undefined) setPosition(resetTo);
    clockRef.current = null;
    setPlaying(false);
  }, [currentPos]);

  const previewGain = () => {
    const a = analysisRef.current;
    return a ? db(settingsRef.current.master.loudness - a.rawLufs) : db(-6);
  };

  const play = useCallback(
    async (from?: number) => {
      const p = prepRef.current;
      if (!p) return;
      const ctx = ensureCtx();
      await ctx.resume();
      graphRef.current?.stop();
      const start = from ?? (position >= p.total - 0.05 ? 0 : position);
      const g = buildGraph(ctx, p, settingsRef.current, { live: true, previewGain: previewGain() });
      const when = ctx.currentTime + 0.05;
      g.start(when, start);
      graphRef.current = g;
      clockRef.current = { when, from: start };
      setPlaying(true);
    },
    [position],
  );

  const seek = (t: number) => {
    if (playing) play(t);
    else setPosition(t);
  };

  // meters, mic level and the clock
  useEffect(() => {
    let raf = 0;
    const buf = new Float32Array(1024);
    let tick = 0;
    const setBar = (el: HTMLDivElement | null | undefined, dB: number, vertical = true) => {
      if (!el) return;
      const f = Math.max(0, Math.min(1, (dB + 60) / 60));
      if (vertical) el.style.height = `${(1 - f) * 100}%`;
      else el.style.width = `${(1 - f) * 100}%`;
    };
    const loop = () => {
      const g = graphRef.current;
      const m = meters.current;
      if (g) {
        for (const [sp, n] of Object.entries(g.voices)) setBar(m[`v:${sp}`], meterDb(n.meter, buf));
        setBar(m.music, meterDb(g.musicMeter, buf));
        setBar(m.sfx, meterDb(g.sfxMeter, buf));
        setBar(m["master:l"], meterDb(g.masterMeter, buf));
        setBar(m["master:r"], meterDb(g.masterMeterR, buf));
        const c = clockRef.current;
        const ctx = ctxRef.current;
        if (c && ctx && tick++ % 4 === 0) {
          const t = c.from + (ctx.currentTime - c.when);
          const total = prepRef.current?.total ?? 60;
          if (t >= total) {
            g.stop();
            graphRef.current = null;
            clockRef.current = null;
            setPlaying(false);
            setPosition(0);
          } else setPosition(Math.max(0, t));
        }
      } else {
        for (const el of Object.values(m)) setBar(el, -100);
      }
      if (micAnalyser.current) {
        const d = meterDb(micAnalyser.current, buf);
        setBar(micRef.current, d, false);
        if (micTextRef.current) micTextRef.current.textContent = `${d.toFixed(0)} dB`;
      } else {
        setBar(micRef.current, -100, false);
        if (micTextRef.current) micTextRef.current.textContent = "";
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => () => {
    graphRef.current?.stop();
    micStream.current?.getTracks().forEach((t) => t.stop());
    ctxRef.current?.close();
  }, []);

  // ---------- mixer changes: heard at once, saved, loudness re-measured ----------

  function changeSettings(next: MixSettings) {
    const prev = settingsRef.current;
    settingsRef.current = next;
    setSettings(next);
    setDirty(true);
    const g = graphRef.current;
    const ctx = ctxRef.current;
    if (g && ctx) {
      g.apply(next);
      if (next.music.duckDb !== prev.music.duckDb) g.reduck(next, ctx.currentTime, currentPos());
      if (next.master.loudness !== prev.master.loudness) g.master.gain.setTargetAtTime(previewGain(), ctx.currentTime, 0.05);
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      saveMixSettings(scriptId, settingsRef.current).then((r) => !r.ok && setError(r.error));
    }, 700);
    if (analyseTimer.current) clearTimeout(analyseTimer.current);
    analyseTimer.current = setTimeout(() => {
      if (prepRef.current && !graphRef.current) analyse(prepRef.current, settingsRef.current);
    }, 1500);
  }

  async function changeMusic(choice: string) {
    setMusic(choice);
    setError(null);
    const wasPlaying = playing;
    stopPlayback();
    setStatus("Changing the music…");
    const r = await setStudioMusic(scriptId, choice);
    if (!r.ok) setError(r.error);
    const s = { ...settingsRef.current, music: { ...settingsRef.current.music, builtIn: choice === "builtin" } };
    settingsRef.current = s;
    setSettings(s);
    if (choice === "auto" && !eleven) await produceEffectsAndMusic(scriptId);
    const p = await rebuild();
    setDirty(true);
    setStatus(null);
    await analyse(p, s);
    if (wasPlaying) play(0);
  }

  // ---------- the voice booth ----------

  async function refreshLine(i: number) {
    lineVersion.current[i]++;
    setTakes(await listTakes(scriptId));
    const p = await rebuild();
    setDirty(true);
    if (!graphRef.current) analyse(p, settingsRef.current);
  }

  async function record() {
    setError(null);
    stopPlayback();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        // Studio capture: the phone's call filters (noise suppression, echo cancelling, auto gain) make voices
        // sound watery and pumped, so they are off; room noise is cleaned gently in the mix instead.
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000 },
      });
      micStream.current = stream;
      const ctx = ensureCtx();
      await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      micAnalyser.current = an;
      // 3-2-1 countdown, measuring the room noise while everyone is quiet
      cancelCount.current = false;
      setPhase("countdown");
      const buf = new Float32Array(1024);
      let loudest = -100;
      for (let c = 3; c > 0; c--) {
        setCount(c);
        const until = performance.now() + 1000;
        while (performance.now() < until) {
          await new Promise((r) => setTimeout(r, 50));
          if (c < 3) {
            an.getFloatTimeDomainData(buf);
            let s = 0;
            for (const v of buf) s += v * v;
            loudest = Math.max(loudest, 10 * Math.log10(Math.max(s / buf.length, 1e-10)));
          }
          if (cancelCount.current) throw new Error("cancelled");
        }
      }
      setNoise(loudest);
      // iPhone: AAC in MP4; other browsers: Opus. High bit rate so the recording is not squashed.
      const type = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 256000 });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const i = line;
      r.onstop = async () => {
        const durationMs = performance.now() - recStart.current;
        closeMic();
        setPhase("saving");
        const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
        const fd = new FormData();
        fd.set("scriptId", scriptId);
        fd.set("line", String(i));
        fd.set("durationMs", String(Math.round(durationMs)));
        fd.set("audio", new File([blob], `line-${i + 1}`, { type: blob.type }));
        try {
          const res = await saveRecordedLine(fd);
          if (!res.ok) setError(res.error);
          else {
            await refreshLine(i);
            if (i < lines.length - 1) setLine(i + 1);
          }
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
        setPhase("idle");
      };
      recorder.current = r;
      recStart.current = performance.now();
      r.start();
      setPhase("recording");
    } catch (e) {
      closeMic();
      setPhase("idle");
      if (!(e instanceof Error && e.message === "cancelled")) {
        setError("The microphone could not be opened. Allow microphone access for this site and try again.");
      }
    }
  }

  function closeMic() {
    micStream.current?.getTracks().forEach((t) => t.stop());
    micStream.current = null;
    micAnalyser.current = null;
  }

  function stopRecording() {
    if (phase === "countdown") {
      cancelCount.current = true;
      return;
    }
    recorder.current?.stop();
    recorder.current = null;
  }

  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => setElapsed((performance.now() - recStart.current) / 1000), 100);
    return () => clearInterval(t);
  }, [phase]);

  async function takeAction(id: string, fn: (id: string) => Promise<{ ok: boolean; error?: string }>) {
    setBusyTake(id);
    setError(null);
    const t = takes.find((x) => x.id === id);
    const r = await fn(id);
    if (!r.ok) setError(r.error ?? "That did not work.");
    else if (t) await refreshLine(t.lineIndex);
    setBusyTake(null);
  }

  // ---------- the production director ----------

  const takeKeys: Record<number, string> = Object.fromEntries(
    lines.map((_, i) => [i, takes.find((t) => t.lineIndex === i && t.starred && t.current)?.id ?? (has[i] ? "machine" : "")]),
  );

  async function direct(scope: "all" | number) {
    const p = prepRef.current;
    if (!p) return;
    setError(null);
    setDirecting(String(scope));
    stopPlayback();
    try {
      const fd = await directorForm({ scope, prep: p, lines, settings: settingsRef.current, keys: takeKeys });
      const res = await fetch(`/api/ads/director/${scriptId}`, { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? `The director could not review it (${res.status}).`);
      setNotes(j.notes);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setDirecting(null);
  }

  // ---------- export ----------

  async function exportMp3() {
    if (exported?.edited && !window.confirm("A new export replaces the cuts you made in the waveform editor. Export anyway?")) return;
    setError(null);
    setExporting(true);
    stopPlayback();
    try {
      let p = prepRef.current;
      const missing = has.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0);
      if (missing.length) {
        if (!tts) throw new Error(`Record line${missing.length > 1 ? "s" : ""} ${missing.map((i) => i + 1).join(", ")} first (in the voice booth), or add a free Azure voice key.`);
        setStatus("Making the machine voices for the unrecorded lines…");
        const v = await produceVoices(scriptId);
        if (!v.ok) throw new Error(v.error);
        missing.forEach((i) => lineVersion.current[i]++);
        p = await rebuild();
      }
      if (!p) throw new Error("The studio is still loading.");
      if (p.over > 0.01) {
        throw new Error(
          `The voices are ${p.over.toFixed(1)} seconds too long for a 1-minute spot with music. Shorten the script by about ${Math.ceil(p.over * 2.2) + 2} words, or record the lines a little faster.`,
        );
      }
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        await saveMixSettings(scriptId, settingsRef.current);
      }
      setStatus("Step 1 of 3 · Rendering the mix: EQ, compression, ducking, loudness, limiter…");
      await new Promise((r) => setTimeout(r, 30));
      const t0 = performance.now();
      const r = await renderMix(p, settingsRef.current);
      const t1 = performance.now();
      setAnalysis({ lufs: r.lufs, peakDb: r.peakDb, rawLufs: r.rawLufs });
      setStatus("Step 2 of 3 · Making the MP3…");
      await new Promise((r) => setTimeout(r, 30));
      const blob = await encodeMp3(r.buffer, (f) => setStatus(`Step 2 of 3 · Making the MP3: ${Math.round(f * 100)}%`));
      const t2 = performance.now();
      setStatus("Step 3 of 3 · Saving…");
      const res = await fetch(`/api/ads/audio/${scriptId}`, {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "x-duration-ms": String(Math.round(p.total * 1000)) },
        body: blob,
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Saving failed (${res.status})`);
      console.info(`studio export: render ${Math.round(t1 - t0)} ms, mp3 ${Math.round(t2 - t1)} ms, upload ${Math.round(performance.now() - t2)} ms`);
      setStatus(`Exported: ${p.total.toFixed(1)} seconds, ${r.lufs.toFixed(1)} LUFS, peak ${r.peakDb.toFixed(1)} dB. Ready for air.`);
      setDirty(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus(null);
    }
    setExporting(false);
  }

  const total = prep?.total ?? 60;
  const recordedCount = has.filter(Boolean).length;

  return (
    <div className="-mx-4 space-y-3 rounded-none bg-slate-950 p-3 text-slate-200 sm:mx-0 sm:rounded-xl sm:p-4" data-testid="studio">
      {/* transport */}
      <div className="sticky top-0 z-20 -mx-3 flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-2 backdrop-blur sm:-mx-4 sm:px-4">
        <span className="mr-1 hidden font-semibold text-white sm:inline">Studio</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${playing ? "bg-red-600 text-white" : "bg-slate-800 text-slate-400"}`}>
          {playing ? "● ON AIR PREVIEW" : "PREVIEW"}
        </span>
        <div className="flex gap-1">
          <button type="button" className="h-9 w-9 rounded bg-slate-800 hover:bg-slate-700" aria-label="Back to the start" onClick={() => seek(0)}>⏮</button>
          {playing ? (
            <button type="button" className="h-9 rounded bg-amber-500 px-3 font-semibold text-slate-900" onClick={() => stopPlayback()} data-testid="pause">❚❚ Pause</button>
          ) : (
            <button type="button" className="h-9 rounded bg-emerald-500 px-3 font-semibold text-slate-900 disabled:opacity-40" disabled={!prep || phase !== "idle"} onClick={() => play()} data-testid="play">
              ▶ Play mix
            </button>
          )}
          <button type="button" className="h-9 w-9 rounded bg-slate-800 hover:bg-slate-700" aria-label="Stop" onClick={() => stopPlayback(0)}>■</button>
        </div>
        <BroadcastMaster
          dark
          name={downloadName}
          disabled={!prep || phase !== "idle"}
          onBefore={() => stopPlayback()}
          getSource={async () => {
            // A mix edited in the waveform editor is mastered as edited.
            if (exported?.edited) {
              const res = await fetch(`/api/ads/audio/${scriptId}?v=${exported.at}`);
              if (!res.ok) throw new Error("Could not load the edited mix.");
              const ac = new AudioContext({ sampleRate: 48000 });
              try { return await ac.decodeAudioData(await res.arrayBuffer()); } finally { void ac.close(); }
            }
            const p = prepRef.current;
            if (!p) throw new Error("The studio is still loading.");
            const missing = has.map((h, i) => (h ? -1 : i)).filter((i) => i >= 0);
            if (missing.length) throw new Error(`Line${missing.length > 1 ? "s" : ""} ${missing.map((i) => i + 1).join(", ")} ${missing.length > 1 ? "have" : "has"} no voice yet. Record ${missing.length > 1 ? "them" : "it"}, or press Export MP3 once to make the machine voices.`);
            return (await renderMix(p, settingsRef.current, { raw: true })).buffer;
          }}
        />
        <span className="rounded bg-black px-2 py-1 font-mono text-sm tabular-nums text-emerald-400" data-testid="clock">
          {fmt(position)} / {fmt(total)}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {dirty && exported && <span className="hidden text-[11px] text-amber-400 sm:inline">Changed since the last export</span>}
          <button type="button" className="h-9 rounded bg-red-600 px-3 font-semibold text-white hover:bg-red-500 disabled:opacity-50" disabled={exporting || !prep || phase !== "idle"} onClick={exportMp3} data-testid="export">
            {exporting ? "Exporting…" : exported ? "Export MP3 again" : "Export MP3"}
          </button>
        </div>
      </div>

      {(status || error) && (
        <div className="space-y-1 text-sm" aria-live="polite">
          {status && <p className="text-slate-300">{status}</p>}
          {error && <p className="rounded bg-red-950 px-2 py-1 text-red-300">{error}</p>}
        </div>
      )}
      {prep && prep.over > 0.01 && (
        <p className="rounded bg-amber-950 px-2 py-1 text-sm text-amber-300">
          The voices are {prep.over.toFixed(1)} s too long for the minute. Shorten the script or record faster takes.
        </p>
      )}

      {exported && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 p-2 text-sm">
          <span className="text-slate-400">On file:</span>
          <b className="text-white">{exported.seconds.toFixed(1)} s</b>
          <audio controls src={`/api/ads/audio/${scriptId}?v=${exported.at}`} className="h-9 min-w-0 flex-1" data-testid="saved-mix" />
          <a className="text-amber-400 underline" href={`/api/ads/audio/${scriptId}`} download={`${downloadName}.mp3`}>Download MP3</a>
          {exported.edited && <span className="rounded bg-sky-900 px-2 py-0.5 text-[11px] text-sky-200">edited</span>}
        </div>
      )}
      <WaveEditorPanel
        scriptId={scriptId}
        version={exported ? exported.at : null}
        dark
        emptyNote={<>No mix to edit yet. Press the red <b className="text-white">Export MP3</b> button at the top first: the finished mix then shows here as a waveform you can cut and clean up.</>}
      />

      <div className="grid gap-3 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
        <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
          <Booth
            lines={lines}
            line={line}
            setLine={setLine}
            takes={takes}
            has={has}
            phase={phase}
            count={count}
            elapsed={elapsed}
            noise={noise}
            micRef={micRef}
            micTextRef={micTextRef}
            onRecord={record}
            onStop={stopRecording}
            onChoose={(id) => takeAction(id, chooseTake)}
            onDelete={(id) => takeAction(id, deleteTake)}
            busyTake={busyTake}
            note={notes?.lines.find((n) => n.line === line + 1) ?? null}
            noteStale={Boolean(notes) && notes!.takeKeys[line] !== undefined && notes!.takeKeys[line] !== takeKeys[line]}
            directorOn={directorOn}
            directing={directing}
            onDirect={() => direct(line)}
            sfx={settings.lineSfx[String(line)] ?? "none"}
            onSfx={(name) => {
              changeSettings({ ...settingsRef.current, lineSfx: { ...settingsRef.current.lineSfx, [String(line)]: name } });
              if (graphRef.current) play(currentPos());
            }}
            onPreviewSfx={(name) => {
              const b = prepRef.current?.builtinSfx[name];
              if (!b) return;
              const ctx = ensureCtx();
              ctx.resume();
              const src = ctx.createBufferSource();
              src.buffer = b.buffer;
              const g = ctx.createGain();
              g.gain.value = Math.min(4, b.gain * previewGain());
              src.connect(g).connect(ctx.destination);
              src.start();
            }}
          />
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-800 pt-3 text-xs sm:grid-cols-4">
            <div><p className="text-slate-500">Speech</p><p className="font-semibold text-white">{prep ? (prep.lineSeconds.reduce((a, b) => a + b, 0) / prep.plan.rate).toFixed(1) : "—"} s</p></div>
            <div><p className="text-slate-500">Music intro</p><p className="font-semibold text-white">{prep ? prep.plan.lead.toFixed(1) : "—"} s</p></div>
            <div><p className="text-slate-500">Ending</p><p className="font-semibold text-white">{prep ? (prep.total - prep.speechEnd).toFixed(1) : "—"} s</p></div>
            <div><p className="text-slate-500">Lines ready</p><p className="font-semibold text-white">{recordedCount} of {lines.length}</p></div>
          </div>
        </section>

        <section className="min-w-0 space-y-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-200">Mixer</h3>
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Music
              <select className="max-w-[14rem] rounded bg-slate-800 px-2 py-1 text-slate-200" value={music} onChange={(e) => changeMusic(e.target.value)} disabled={exporting} data-testid="music-choice">
                <option value="auto">{eleven ? "Made to fit (ElevenLabs)" : "My tracks, matched to the mood"}</option>
                <option value="builtin">Built-in music bed</option>
                {tracks.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.mood})</option>)}
              </select>
            </label>
          </div>
          <Console settings={settings} speakers={speakers} hasSfx={Boolean(prep?.effects.some(Boolean))} meters={meters} lufs={analysis?.lufs ?? null} onChange={changeSettings} />
          <p className="text-[11px] text-slate-500">Changes are heard while the mix plays and are saved with the ad. Double-click a fader to reset it.</p>
        </section>
      </div>

      <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-200">Timeline</h3>
          <p className="text-xs tabular-nums text-slate-400" data-testid="readout">
            Length {total.toFixed(1)} s · {analysis ? `${analysis.lufs.toFixed(1)} LUFS · peak ${analysis.peakDb.toFixed(1)} dB` : "measuring…"}
          </p>
        </div>
        <Timeline prep={prep} lineSfx={settings.lineSfx} speakers={speakers} duckDb={settings.music.duckDb} position={position} line={line} onSeek={seek} onPickLine={(i) => phase === "idle" && setLine(i)} />
        <p className="mt-1 text-[11px] text-slate-500">Click the timeline to jump there. Click a clip to open its line in the voice booth. Dashed clips are not recorded yet.</p>
      </section>
      <DirectorPanel
        notes={notes}
        keys={takeKeys}
        busy={directing}
        configured={directorOn}
        ready={Boolean(prep)}
        onReview={() => direct("all")}
        onPickLine={(i) => {
          if (phase === "idle") setLine(i);
          document.querySelector("[data-testid=booth]")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      />
    </div>
  );
}
