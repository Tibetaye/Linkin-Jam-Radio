// Shared pieces for the Home page charts. Colors were checked with the data-viz validator:
// brand orange #c76f00 and blue #257de0 pass colorblind separation and 3:1 contrast on white.

export const C = {
  orange: "#c76f00",
  blue: "#257de0",
  aqua: "#00b894",
  track: "#fde7c7",
  warning: "#fbb315",
  grid: "#e7e7e7",
  axis: "#c2c2c2",
};

export function compactBirr(santim: number) {
  const birr = santim / 100;
  if (birr >= 1_000_000) return `${(birr / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (birr >= 10_000) return `${Math.round(birr / 1000)}K`;
  return Math.round(birr).toLocaleString("en-US");
}

export const fullBirr = (santim: number) => `${Math.round(santim / 100).toLocaleString("en-US")} birr`;

export function ChartCard({
  title,
  am,
  subtitle,
  table,
  className = "",
  children,
}: {
  title: string;
  am?: string;
  subtitle?: string;
  table?: { head: string[]; rows: (string | number)[][] };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`card flex flex-col ${className}`}>
      <header className="mb-4">
        <h2 className="font-semibold">
          {title}
          {am && <span className="ml-2 text-xs font-normal text-brand-dark">{am}</span>}
        </h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </header>
      <div className="flex-1">{children}</div>
      {table && table.rows.length > 0 && (
        <details className="mt-4 text-xs text-slate-600">
          <summary className="cursor-pointer select-none text-slate-500 hover:text-ink">Show as table</summary>
          <table className="mt-2 w-full tabular-nums">
            <thead>
              <tr>{table.head.map((h) => <th key={h} className="py-1 text-left font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-t border-slate-100">
                  {r.map((c, j) => <td key={j} className="py-1">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

// Horizontal bars, one series: label on the left, value at the tip.
export function HBars({ rows, color, format }: { rows: { label: string; value: number; href?: string; tip?: string }[]; color: string; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label}>
          <p className="mb-1 truncate text-xs text-slate-600">{r.label}</p>
          <div className="flex items-center gap-2">
            {r.value > 0 && <div
              tabIndex={0}
              data-tip-value={format(r.value)}
              data-tip-label={r.tip ?? r.label}
              className="h-5 cursor-default rounded-r outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand/40"
              style={{ width: `${Math.max(1.5, (r.value / max) * 70)}%`, background: color }}
            />}
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-ink">{format(r.value)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
