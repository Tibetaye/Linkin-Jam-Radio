import Link from "next/link";
import { formatGregorian } from "@/lib/dates";
import { formatEthiopian } from "@/lib/ethiopian";

const TONES = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
  brand: "bg-brand-soft text-brand-dark ring-brand/30",
} as const;

export type Tone = keyof typeof TONES;

export function Badge({ tone = "slate", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  am,
  action,
}: {
  title: string;
  am?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        {am && <p className="text-sm text-brand-dark">{am}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, href, tone }: { label: string; value: React.ReactNode; href?: string; tone?: Tone }) {
  const body = (
    <div className="card h-full">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${tone === "red" ? "text-red-700" : "text-ink"}`}>{value}</p>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</p>;
}

export function DualDate({ iso }: { iso: string }) {
  return (
    <span className="whitespace-nowrap">
      {formatGregorian(iso)}
      <span className="block text-xs text-slate-500">{formatEthiopian(iso)}</span>
    </span>
  );
}
