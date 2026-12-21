"use client";

import { useRef, useState } from "react";

type Tip = { value: string; label: string; x: number; y: number } | null;

// One tooltip for a chart. Any mark with data-tip-value / data-tip-label shows it on hover or keyboard focus.
export function ChartHover({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip>(null);

  function show(target: EventTarget | null) {
    const el = (target as HTMLElement | null)?.closest<HTMLElement>("[data-tip-value]");
    if (!el || !box.current) return setTip(null);
    const r = el.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    setTip({
      value: el.dataset.tipValue ?? "",
      label: el.dataset.tipLabel ?? "",
      x: Math.min(Math.max(r.left - b.left + r.width / 2, 70), b.width - 70),
      y: r.top - b.top,
    });
  }

  return (
    <div
      ref={box}
      className={`relative ${className}`}
      onPointerOver={(e) => show(e.target)}
      onPointerLeave={() => setTip(null)}
      onFocus={(e) => show(e.target)}
      onBlur={() => setTip(null)}
    >
      {children}
      {tip && (
        <div
          role="status"
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-ink px-3 py-2 text-xs shadow-lg"
          style={{ left: tip.x, top: tip.y - 8 }}
        >
          <span className="block text-sm font-semibold text-white">{tip.value}</span>
          <span className="block text-slate-300">{tip.label}</span>
        </div>
      )}
    </div>
  );
}
