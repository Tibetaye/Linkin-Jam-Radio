import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { BREAK_START_MINUTE, POSITIONS, SHOWS, type ShowCode } from "@/lib/shows";
import { Badge, DualDate, PageHeader } from "@/components/ui";
import { RewriteButton } from "@/components/program/RewriteButton";
import { PrintButton } from "@/components/print/PrintButton";
import { deleteEpisode, saveTopic } from "../actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Fact = { fact: string; source: string };

export default async function EpisodePage({
  params,
  searchParams,
}: {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ msg?: string }>;
}) {
  await requireStaff();
  const { date } = await params;
  const { msg } = await searchParams;
  const [ep, bookings] = await Promise.all([
    db.episode.findUnique({ where: { airDate: date }, include: { topics: { orderBy: { position: "asc" } } } }),
    db.booking.findMany({ where: { airDate: date }, include: { partner: true }, orderBy: [{ breakNo: "asc" }, { position: "asc" }] }),
  ]);
  if (!ep) notFound();
  const show = ep.show as ShowCode;
  const total = ep.topics.reduce((s, t) => s + (t.estMinutes ?? 0), 0);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={SHOWS[show].name}
        am={SHOWS[show].nameAm}
        action={
          <div className="no-print flex gap-2">
            <Link className="btn-ghost" href="/program">← This week</Link>
            <PrintButton />
          </div>
        }
      />
      <p className="text-sm"><DualDate iso={date} /> · {ep.topics.length} topics · about {total.toFixed(0)} minutes of talk</p>
      {msg && <p className="no-print rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</p>}

      <section className="card">
        <h2 className="mb-2 font-semibold">Topics</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          {ep.topics.map((t) => (
            <li key={t.id}><a href={`#t-${t.position}`} className="hover:underline">{t.title}</a> {t.estMinutes ? <span className="text-slate-500">· {t.estMinutes} min</span> : null}</li>
          ))}
        </ol>
      </section>

      {ep.topics.map((t) => {
        const facts = (t.facts ?? []) as Fact[];
        const ads = bookings.filter((b) => b.breakNo === t.position);
        return (
          <div key={t.id} className="space-y-6">
          <section id={`t-${t.position}`} className="card space-y-3 print:break-before-page">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{t.position}. {t.title}</h2>
              {t.status === "READY" ? <Badge tone="green">Checked</Badge> : t.script ? <Badge tone="amber">Draft</Badge> : <Badge tone="red">Not written</Badge>}
            </div>
            {t.brief && <p className="text-sm text-slate-600">{t.brief}</p>}
            {t.sourceNote && <p className="break-words text-xs text-slate-500">Sources: {t.sourceNote}</p>}
            {t.script && <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 leading-relaxed print:bg-white" lang="am">{t.script}</div>}
            {facts.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-slate-600">Facts used ({facts.length}). Check any in red before air.</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {facts.map((f, i) => (
                    <li key={i} className={f.source.includes("CHECK") ? "text-red-700" : ""}>{f.fact} <span className="text-xs text-slate-500">({f.source})</span></li>
                  ))}
                </ul>
              </details>
            )}
            <div className="no-print flex flex-wrap items-start gap-2">
              <RewriteButton date={date} position={t.position} label={t.script ? "Write again" : "Write the analysis"} />
              {t.script && (
                <details className="w-full">
                  <summary className="cursor-pointer text-sm text-brand-dark">Edit the text or mark it checked</summary>
                  <form action={saveTopic} className="mt-2 space-y-2">
                    <input type="hidden" name="date" value={date} />
                    <input type="hidden" name="id" value={t.id} />
                    <textarea name="script" defaultValue={t.script} rows={14} className="input leading-relaxed" lang="am" />
                    <select name="status" defaultValue={t.status} className="input w-auto">
                      <option value="DRAFTED">Draft, needs checking</option>
                      <option value="READY">Checked, ready for air</option>
                    </select>
                    <button className="btn">Save</button>
                  </form>
                </details>
              )}
            </div>
          </section>
          <section className="rounded-xl border-2 border-dashed border-brand/40 bg-brand-soft/40 p-4">
            <h3 className="text-sm font-semibold text-brand-dark">
              Ad break {t.position} · 3 one-minute spots{BREAK_START_MINUTE[t.position] !== undefined ? ` · about minute ${BREAK_START_MINUTE[t.position]}` : ""}
            </h3>
            <ol className="mt-2 space-y-1 text-sm">
              {POSITIONS.map((p) => {
                const a = ads.find((x) => x.position === p);
                return (
                  <li key={p} className="flex gap-2">
                    <span className="text-slate-500">Spot {p}:</span>
                    {a ? <span className="font-medium">{a.partner.name}{a.adTitle ? ` · ${a.adTitle}` : ""}</span> : <span className="text-slate-400">open, book it on the ad calendar</span>}
                  </li>
                );
              })}
            </ol>
          </section>
          </div>
        );
      })}
      <form action={deleteEpisode} className="no-print">
        <input type="hidden" name="date" value={ep.airDate} />
        <ConfirmButton message={`Delete this program (${ep.airDate}) with its topics and scripts? Ad bookings on that day are kept.`}>Delete this program</ConfirmButton>
      </form>
    </div>
  );
}
