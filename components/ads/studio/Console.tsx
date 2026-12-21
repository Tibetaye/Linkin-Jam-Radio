"use client";

import { EQ_LABEL, EQ_PRESETS, LOUDNESS, LOUDNESS_TEXT, VOICE_FX, VOICE_FX_LABEL, type EqPreset, type Loudness, type MixSettings, type VoiceFx } from "@/lib/mixSettings";
import { SPEAKER_COLORS } from "./Timeline";

export type MeterRefs = React.MutableRefObject<Record<string, HTMLDivElement | null>>;

function Meter({ id, meters }: { id: string; meters: MeterRefs }) {
  return (
    <div className="relative h-36 w-2.5 overflow-hidden rounded-sm bg-slate-800" title="Level">
      <div className="absolute inset-0 bg-gradient-to-t from-emerald-500 via-yellow-400 to-red-500" />
      <div
        ref={(el) => {
          meters.current[id] = el;
        }}
        className="absolute inset-x-0 top-0 bg-slate-800"
        style={{ height: "100%" }}
      />
    </div>
  );
}

function Fader({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <input
      type="range"
      min={-24}
      max={12}
      step={0.5}
      value={value}
      aria-label={`${label} level`}
      onChange={(e) => onChange(Number(e.target.value))}
      onDoubleClick={() => onChange(0)}
      className="studio-fader h-36 w-6 accent-amber-400"
    />
  );
}

function MuteSolo({ mute, solo, onMute, onSolo, label }: { mute: boolean; solo: boolean; onMute: () => void; onSolo: () => void; label: string }) {
  return (
    <div className="flex gap-1">
      <button
        type="button"
        aria-pressed={mute}
        aria-label={`Mute ${label}`}
        onClick={onMute}
        className={`h-7 w-7 rounded text-xs font-bold ${mute ? "bg-red-500 text-white" : "bg-slate-700 text-slate-300"}`}
      >
        M
      </button>
      <button
        type="button"
        aria-pressed={solo}
        aria-label={`Solo ${label}`}
        onClick={onSolo}
        className={`h-7 w-7 rounded text-xs font-bold ${solo ? "bg-yellow-400 text-slate-900" : "bg-slate-700 text-slate-300"}`}
      >
        S
      </button>
    </div>
  );
}

const dbText = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;

function Strip({ title, color, children }: { title: string; color: string; children: React.ReactNode }) {
  return (
    <div className="flex w-[5.75rem] shrink-0 flex-col items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 p-2" data-testid={`strip-${title}`}>
      <p className="w-full truncate text-center text-xs font-semibold" style={{ color }} title={title}>
        {title}
      </p>
      {children}
    </div>
  );
}

export function Console({
  settings,
  speakers,
  hasSfx,
  meters,
  lufs,
  onChange,
}: {
  settings: MixSettings;
  speakers: string[];
  hasSfx: boolean;
  meters: MeterRefs;
  lufs: number | null;
  onChange: (s: MixSettings) => void;
}) {
  const lanes = [...new Set(speakers)];
  const voice = (sp: string, patch: Partial<MixSettings["voices"][string]>) =>
    onChange({ ...settings, voices: { ...settings.voices, [sp]: { ...settings.voices[sp], ...patch } } });
  const music = (patch: Partial<MixSettings["music"]>) => onChange({ ...settings, music: { ...settings.music, ...patch } });
  const sfx = (patch: Partial<MixSettings["sfx"]>) => onChange({ ...settings, sfx: { ...settings.sfx, ...patch } });

  return (
    <div className="flex gap-2 overflow-x-auto pb-2" data-testid="mixer">
      {lanes.map((sp, li) => {
        const v = settings.voices[sp];
        if (!v) return null;
        return (
          <Strip key={sp} title={sp} color={SPEAKER_COLORS[li % SPEAKER_COLORS.length]}>
            <select
              className="w-full rounded bg-slate-800 px-1 py-1 text-[11px] text-slate-200"
              value={v.eq}
              aria-label={`${sp} EQ`}
              onChange={(e) => voice(sp, { eq: e.target.value as EqPreset })}
            >
              {EQ_PRESETS.map((p) => <option key={p} value={p}>{EQ_LABEL[p]}</option>)}
            </select>
            <select
              className="w-full rounded bg-slate-800 px-1 py-1 text-[11px] text-slate-200"
              value={v.fx}
              aria-label={`${sp} effect`}
              onChange={(e) => voice(sp, { fx: e.target.value as VoiceFx })}
            >
              {VOICE_FX.map((f) => <option key={f} value={f}>{VOICE_FX_LABEL[f]}</option>)}
            </select>
            {(v.fx === "room" || v.fx === "hall" || v.fx === "echo") && (
              <label className="w-full text-center text-[10px] text-slate-400">
                Amount {Math.round(v.fxMix * 100)}%
                <input type="range" min={0} max={1} step={0.05} value={v.fxMix} onChange={(e) => voice(sp, { fxMix: Number(e.target.value) })} className="w-full accent-violet-400" aria-label={`${sp} effect amount`} />
              </label>
            )}
            <label className="flex items-center gap-1 text-[11px] text-slate-300">
              <input type="checkbox" checked={v.comp} onChange={(e) => voice(sp, { comp: e.target.checked })} /> Compressor
            </label>
            <label className="w-full text-center text-[10px] text-slate-400">
              Pan {v.pan === 0 ? "C" : v.pan < 0 ? `L${Math.round(-v.pan * 100)}` : `R${Math.round(v.pan * 100)}`}
              <input
                type="range"
                min={-1}
                max={1}
                step={0.1}
                value={v.pan}
                onChange={(e) => voice(sp, { pan: Number(e.target.value) })}
                onDoubleClick={() => voice(sp, { pan: 0 })}
                className="w-full accent-sky-400"
                aria-label={`${sp} pan`}
              />
            </label>
            <div className="flex items-end gap-2">
              <Fader value={v.gainDb} label={sp} onChange={(g) => voice(sp, { gainDb: g })} />
              <Meter id={`v:${sp}`} meters={meters} />
            </div>
            <p className="text-[11px] tabular-nums text-slate-300">{dbText(v.gainDb)}</p>
            <MuteSolo label={sp} mute={v.mute} solo={v.solo} onMute={() => voice(sp, { mute: !v.mute })} onSolo={() => voice(sp, { solo: !v.solo })} />
          </Strip>
        );
      })}

      <Strip title="MUSIC" color="#4ade80">
        <label className="w-full text-center text-[10px] text-slate-400">
          Duck {settings.music.duckDb} dB
          <input
            type="range"
            min={6}
            max={30}
            step={1}
            value={settings.music.duckDb}
            onChange={(e) => music({ duckDb: Number(e.target.value) })}
            onDoubleClick={() => music({ duckDb: 17 })}
            className="w-full accent-emerald-400"
            aria-label="How far the music goes under the voices"
          />
        </label>
        <p className="text-center text-[10px] leading-tight text-slate-500">under the voices while they speak</p>
        <div className="flex items-end gap-2">
          <Fader value={settings.music.gainDb} label="Music" onChange={(g) => music({ gainDb: g })} />
          <Meter id="music" meters={meters} />
        </div>
        <p className="text-[11px] tabular-nums text-slate-300">{dbText(settings.music.gainDb)}</p>
        <MuteSolo label="music" mute={settings.music.mute} solo={settings.music.solo} onMute={() => music({ mute: !settings.music.mute })} onSolo={() => music({ solo: !settings.music.solo })} />
      </Strip>

      {(hasSfx || Object.values(settings.lineSfx).some((x) => x !== "none")) && (
        <Strip title="SFX" color="#f472b6">
          <p className="text-center text-[10px] leading-tight text-slate-500">Pick effects per line in the voice booth</p>
          <div className="flex items-end gap-2">
            <Fader value={settings.sfx.gainDb} label="Effects" onChange={(g) => sfx({ gainDb: g })} />
            <Meter id="sfx" meters={meters} />
          </div>
          <p className="text-[11px] tabular-nums text-slate-300">{dbText(settings.sfx.gainDb)}</p>
          <MuteSolo label="effects" mute={settings.sfx.mute} solo={settings.sfx.solo} onMute={() => sfx({ mute: !settings.sfx.mute })} onSolo={() => sfx({ solo: !settings.sfx.solo })} />
        </Strip>
      )}

      <Strip title="MASTER" color="#f8fafc">
        <select
          className="w-full rounded bg-slate-800 px-1 py-1 text-[11px] text-slate-200"
          value={settings.master.loudness}
          aria-label="Loudness target"
          onChange={(e) => onChange({ ...settings, master: { loudness: Number(e.target.value) as Loudness } })}
        >
          {LOUDNESS.map((l) => <option key={l} value={l}>{l} LUFS</option>)}
        </select>
        <p className="text-center text-[10px] leading-tight text-slate-500">{LOUDNESS_TEXT[settings.master.loudness]}</p>
        <div className="flex items-end gap-1">
          <Meter id="master:l" meters={meters} />
          <Meter id="master:r" meters={meters} />
        </div>
        <p className="text-[11px] tabular-nums text-slate-300">{lufs !== null ? `${lufs.toFixed(1)} LUFS` : "—"}</p>
        <p className="text-[10px] text-slate-500">Limit −1 dBFS</p>
      </Strip>
    </div>
  );
}
