import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { weekday } from "@/lib/dates";
import { BREAKS, BREAK_START_MINUTE, SHOWS, showForWeekday } from "@/lib/shows";
import { Badge, DualDate, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ads/SubmitButton";
import { programAiConfigured } from "@/lib/ai/programWriter";
import { PrintButton } from "../../invoices/[id]/PrintButton";
import { clearTopic, gatherNews, getIdeas, saveNotes, saveTopic, useItem, writeTopic } from "../actions";

export const dynamic = "force-dynamic";
// News search and writing a 10-minute segment can each take a couple of minutes.
export const maxDuration = 300;

const REGION: Record<string, { label: string; tone: "brand" | "green" | "slate" }> = {
  ETHIOPIA: { label: "Ethiopia", tone: "green" },
  AFRICA: { label: "Africa", tone: "brand" },
  WORLD: { label: "World", tone: "slate" },
};

const mmss = (m: number) => `${String(Math.floor(m)).padStart(2, "0")}:00`;
const segStart = (n: number) => (n === 1 ? 0 : BREAK_START_MINUTE[n - 1] + 3);

type Fact = { fact: string; source: string };

export default async function EpisodePage({
  params,
  searchParams,
}: {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ err?: string; msg?: string }>;
}) {
  const { date } = await params;
  const { err, msg } = await searchParams;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const show = showForWeekday(weekday(date));
  if (!show) notFound();
  const [ep, bookings] = await Promise.all([
    db.episode.findUnique({ where: { airDate: date }, include: { news: { orderBy: { createdAt: "asc" } }, topics: { orderBy: { position: "asc" } } } }),
    db.booking.findMany({ where: { airDate: date }, include: { partner: true }, orderBy: [{ breakNo: "asc" }, { position: "asc" }] }),
  ]);
  const topics = ep?.topics ?? [];
  const stories = ep?.news.filter((n) => n.region !== "IDEA") ?? [];
  const ideas = ep?.news.filter((n) => n.region === "IDEA") ?? [];
  const ai = programAiConfigured();
  const totalMin = topics.reduce((s, t) => s + (t.estMinutes ?? 0), 0);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={SHOWS[show].name}
        am={SHOWS[show].nameAm}
        action={
          <div className="no-print flex gap-2">
            <Link className="btn-ghost" href="/program">← All shows</Link>
            <PrintButton />
          </div>
        }
      />
      <p className="text-sm"><DualDate iso={date} /></p>
      {msg && <p className="no-print rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</p>}
      {err && <p className="no-print rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}

      {/* Running order */}
      <section className="card">
        <h2 className="mb-3 font-semibold">Running order <span className="text-sm font-normal text-slate-500">· {totalMin ? `${totalMin.toFixed(0)} min of talk written` : "no scripts yet"}</span></h2>
        <ol className="space-y-2 text-sm">
          {[1, 2, 3, 4].map((n) => {
            const t = topics.find((x) => x.position === n);
            const ads = bookings.filter((b) => b.breakNo === n);
            return (
              <li key={n} className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-12 font-mono text-slate-500">{mmss(segStart(n))}</span>
                  <a href={`#seg-${n}`} className="font-medium hover:underline">Segment {n}: {t?.title ?? "not planned yet"}</a>
                  {t?.status === "READY" ? <Badge tone="green">Ready</Badge> : t?.script ? <Badge tone="amber">Draft</Badge> : null}
                  {t?.estMinutes ? <span className="text-xs text-slate-500">{t.estMinutes} min</span> : null}
                </div>
                <div className="flex flex-wrap items-start gap-2 rounded-lg bg-brand-soft/60 px-2 py-1">
                  <span className="w-12 font-mono text-slate-500">{mmss(BREAK_START_MINUTE[n])}</span>
                  <span className="text-brand-dark">Ad break {n}:</span>
                  <span>{ads.length ? ads.map((a) => `${a.position}. ${a.partner.name}${a.adTitle ? ` (${a.adTitle})` : ""}`).join(" · ") : <span className="text-slate-500">no spots booked</span>}</span>
                </div>
              </li>
            );
          })}
          <li className="flex gap-2"><span className="w-12 font-mono text-slate-500">55:00</span><span>Closing and station ident</span></li>
        </ol>
      </section>

      {/* Finding topics */}
      <section className="no-print card space-y-4" id={show === "SAT" ? "news" : "ideas"}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">{show === "SAT" ? "This week's news" : "Topic ideas"}</h2>
          {show === "SAT" && (
            <form action={gatherNews}>
              <input type="hidden" name="date" value={date} />
              <SubmitButton pending="Searching the news… (1–2 minutes)" disabled={!ai}>{stories.length ? "Search again" : "Find this week's hot news"}</SubmitButton>
            </form>
          )}
          <form action={getIdeas}>
            <input type="hidden" name="date" value={date} />
            <SubmitButton className={show === "SAT" ? "btn-ghost" : "btn"} pending="Thinking of topics…" disabled={!ai}>Suggest topic ideas</SubmitButton>
          </form>
        </div>
        {show === "SAT" && <p className="text-xs text-slate-500">Searches BBC, CNN, Al Jazeera, Fana, ENA, EBC, Addis Standard, The Reporter, VOA, DW, Reuters, AP and Africanews, aiming for about a quarter Ethiopian, a quarter African and half international.</p>}
        {[...stories, ...ideas].length > 0 && (
          <ul className="divide-y divide-slate-100">
            {[...stories, ...ideas].map((s) => (
              <li key={s.id} className="flex flex-wrap items-start gap-3 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {REGION[s.region] ? <Badge tone={REGION[s.region].tone}>{REGION[s.region].label}</Badge> : <Badge>Idea</Badge>}
                    <span className="font-medium">{s.title}</span>
                  </div>
                  <p className="text-sm text-slate-600">{s.summary}</p>
                  <p className="text-xs text-slate-500">
                    {s.source}
                    {s.url && /^https:\/\//.test(s.url) && <> · <a className="underline" href={s.url} target="_blank" rel="noreferrer">read</a></>}
                    {s.why && <> · {s.why}</>}
                  </p>
                </div>
                <form action={useItem}>
                  <input type="hidden" name="date" value={date} />
                  <input type="hidden" name="itemId" value={s.id} />
                  <button className="btn-ghost text-sm" disabled={topics.length >= 4}>Use as a segment</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* The four segments */}
      {BREAKS.map((n) => {
        const t = topics.find((x) => x.position === n);
        const facts = (t?.facts ?? []) as Fact[];
        return (
          <section key={n} id={`seg-${n}`} className="card space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">Segment {n}</h2>
              <span className="text-xs text-slate-500">{mmss(segStart(n))}–{mmss(BREAK_START_MINUTE[n])}, then ad break {n}</span>
              {t?.status === "READY" && <Badge tone="green">Ready for air</Badge>}
            </div>
            <form action={saveTopic} className="space-y-3">
              <input type="hidden" name="date" value={date} />
              <input type="hidden" name="position" value={n} />
              <input name="title" defaultValue={t?.title ?? ""} placeholder="Topic title" className="input" />
              <div className="no-print grid gap-3 sm:grid-cols-2">
                <textarea name="brief" defaultValue={t?.brief ?? ""} rows={3} placeholder="What to cover (angle, key points, guests)" className="input" />
                <textarea name="sourceNote" defaultValue={t?.sourceNote ?? ""} rows={3} placeholder="Sources and links" className="input" />
              </div>
              {t?.script !== undefined && t?.script !== null && (
                <>
                  <textarea name="script" defaultValue={t.script} rows={16} className="input font-[family-name:var(--font-ethiopic)] leading-relaxed print:hidden" lang="am" />
                  <div className="hidden whitespace-pre-wrap leading-relaxed print:block" lang="am">{t.script}</div>
                  <p className="text-xs text-slate-500">About {t.estMinutes ?? "?"} minutes read aloud.</p>
                </>
              )}
              {t && (
                <label className="no-print flex items-center gap-2 text-sm">
                  <span className="text-slate-500">Status</span>
                  <select name="status" defaultValue={t.status} className="input w-auto">
                    <option value="PLANNED">Planned</option>
                    <option value="DRAFTED">Draft, needs checking</option>
                    <option value="READY">Checked, ready for air</option>
                  </select>
                </label>
              )}
              <div className="no-print flex flex-wrap gap-2">
                <button className="btn">Save</button>
              </div>
            </form>
            {facts.length > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-slate-600">Facts used ({facts.length}). Check anything marked CHECK before air.</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {facts.map((f, i) => (
                    <li key={i} className={f.source.includes("CHECK") ? "text-red-700" : ""}>{f.fact} <span className="text-xs text-slate-500">({f.source})</span></li>
                  ))}
                </ul>
              </details>
            )}
            {t && (
              <div className="no-print flex flex-wrap gap-2">
                <form action={writeTopic}>
                  <input type="hidden" name="date" value={date} />
                  <input type="hidden" name="position" value={n} />
                  <SubmitButton className="btn-ghost" pending="Claude is writing… (up to 2 minutes)" disabled={!ai}>
                    {t.script ? "Rewrite the script" : "Write the Amharic script"}
                  </SubmitButton>
                </form>
                <form action={clearTopic}>
                  <input type="hidden" name="date" value={date} />
                  <input type="hidden" name="position" value={n} />
                  <button className="text-sm text-red-700 hover:underline">Clear segment</button>
                </form>
              </div>
            )}
          </section>
        );
      })}

      <form action={saveNotes} className="no-print card space-y-2">
        <input type="hidden" name="date" value={date} />
        <h2 className="font-semibold">Producer notes</h2>
        <textarea name="notes" defaultValue={ep?.notes ?? ""} rows={3} className="input" placeholder="Guests, phone-ins, music choices…" />
        <button className="btn-ghost">Save notes</button>
      </form>
    </div>
  );
}
