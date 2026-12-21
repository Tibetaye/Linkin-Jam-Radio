"use client";

import { useMemo } from "react";
import { CURVE_RATE, musicCurve, type Prep } from "../engine";

const W = 1000;
const SECONDS = 60;
const x = (t: number) => (t / SECONDS) * W;
export const SPEAKER_COLORS = ["#f59e0b", "#38bdf8", "#a78bfa", "#34d399", "#f472b6", "#fb923c"];

export function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, "0")}:${s.toFixed(1).padStart(4, "0")}`;
}

// 60-second ruler, a lane of clips per voice, the music lane with its ducking curve, effects, and the playhead.
export function Timeline({
  prep,
  lineSfx,
  speakers,
  duckDb,
  position,
  line,
  onSeek,
  onPickLine,
}: {
  prep: Prep | null;
  lineSfx: Record<string, string>;
  speakers: string[];
  duckDb: number;
  position: number;
  line: number;
  onSeek: (t: number) => void;
  onPickLine: (i: number) => void;
}) {
  const lanes = [...new Set(speakers)];
  const laneH = 24;
  const top = 18;
  const musicTop = top + lanes.length * (laneH + 4) + 4;
  const musicH = 44;
  const sfxTop = musicTop + musicH + 6;
  const H = sfxTop + 16;

  const curvePath = useMemo(() => {
    if (!prep) return "";
    const c = musicCurve(prep, duckDb);
    let max = 0;
    for (const v of c) max = Math.max(max, v);
    if (max <= 0) return "";
    const step = Math.max(1, Math.round(CURVE_RATE / 10));
    const pts: string[] = [];
    for (let k = 0; k < c.length; k += step) {
      const dB = 20 * Math.log10(Math.max(c[k], 1e-6) / max);
      const y = musicTop + musicH - Math.max(0, Math.min(1, (dB + 30) / 30)) * (musicH - 4);
      pts.push(`${x(k / CURVE_RATE).toFixed(1)},${y.toFixed(1)}`);
    }
    const end = x((c.length - 1) / CURVE_RATE).toFixed(1);
    return `M0,${musicTop + musicH} L${pts.join(" L")} L${end},${musicTop + musicH} Z`;
  }, [prep, duckDb, musicTop]);

  function click(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const t = ((e.clientX - r.left) / r.width) * SECONDS;
    onSeek(Math.max(0, Math.min(prep?.total ?? SECONDS, t)));
  }

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="min-w-[640px] w-full cursor-pointer select-none"
        onClick={click}
        role="img"
        aria-label="Timeline of the ad: voices, music and effects over 60 seconds"
        data-testid="timeline"
      >
        {/* ruler */}
        {Array.from({ length: SECONDS / 5 + 1 }, (_, i) => i * 5).map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={10} y2={H} stroke="#334155" strokeWidth={t % 15 === 0 ? 1 : 0.5} />
            <text x={x(t) + 2} y={9} fontSize={8} fill="#94a3b8">{t}s</text>
          </g>
        ))}
        <line x1={x(60) - 1} x2={x(60) - 1} y1={0} y2={H} stroke="#ef4444" strokeWidth={2} />
        {/* voice lanes */}
        {lanes.map((sp, li) => {
          const y = top + li * (laneH + 4);
          const color = SPEAKER_COLORS[li % SPEAKER_COLORS.length];
          return (
            <g key={sp}>
              <rect x={0} y={y} width={W} height={laneH} fill="#0f172a" opacity={0.6} />
              <text x={3} y={y + 9} fontSize={8} fill="#cbd5e1">{sp}</text>
              {prep?.starts.map((s0, i) => {
                if (speakers[i] !== sp) return null;
                const w = x(prep.lineSeconds[i] / prep.plan.rate);
                const missing = !prep.voices[i];
                return (
                  <g
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPickLine(i);
                    }}
                  >
                    <rect
                      x={x(s0)}
                      y={y + 2}
                      width={Math.max(2, w)}
                      height={laneH - 4}
                      rx={3}
                      fill={missing ? "transparent" : color}
                      fillOpacity={missing ? 0 : 0.75}
                      stroke={i === line ? "#fff" : missing ? color : "none"}
                      strokeDasharray={missing ? "3 2" : undefined}
                      strokeWidth={i === line ? 1.5 : 1}
                    />
                    <text x={x(s0) + 3} y={y + laneH - 7} fontSize={8} fill={missing ? color : "#0f172a"} fontWeight={600}>
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
        {/* music lane */}
        <rect x={0} y={musicTop} width={W} height={musicH} fill="#0f172a" opacity={0.6} />
        {curvePath && <path d={curvePath} fill="#22c55e" fillOpacity={0.25} stroke="#4ade80" strokeWidth={1} />}
        <text x={3} y={musicTop + 9} fontSize={8} fill="#cbd5e1">MUSIC · ducks {duckDb} dB under the voice</text>
        {/* effects */}
        <text x={3} y={sfxTop + 9} fontSize={8} fill="#cbd5e1">SFX</text>
        {prep?.starts.map((_, i) =>
          prep.effects[i] || (lineSfx[String(i)] && lineSfx[String(i)] !== "none") ? (
            <path key={i} d={`M${x(Math.max(0, prep.starts[i] - 0.3))},${sfxTop + 2} l5,5 l-5,5 l-5,-5 Z`} fill="#f472b6" />
          ) : null,
        )}
        {/* end of the spot and playhead */}
        {prep && <rect x={x(prep.total)} y={10} width={Math.max(0, W - x(prep.total))} height={H - 10} fill="#020617" opacity={0.55} />}
        <line x1={x(position)} x2={x(position)} y1={10} y2={H} stroke="#f8fafc" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
