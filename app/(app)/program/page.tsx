import Link from "next/link";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteEpisode } from "./actions";
import { db } from "@/lib/db";
import { SHOWS, type ShowCode } from "@/lib/shows";
import { Badge, DualDate, PageHeader } from "@/components/ui";
import { programAiConfigured } from "@/lib/ai/programWriter";
import { PrepareButton } from "@/components/program/PrepareButton";
import { nextAirDate } from "./actions";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";
// Each step (search, then one analysis at a time) runs as its own request of up to 5 minutes.
export const maxDuration = 300;

const ORDER: ShowCode[] = ["SAT", "TUE", "THU"];
const BLURB: Record<ShowCode, string> = {
  SAT: "Finds the 5 or 6 hottest local, regional and international news stories of the week and writes the analysis and interpretation of each in Amharic.",
  TUE: "Finds the week's 5 or 6 most talked-about entertainment and culture stories and writes each one up in Amharic.",
  THU: "Picks 5 or 6 interesting general-knowledge subjects for the week and explains each in Amharic.",
};

export default async function ProgramPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  await requireStaff();
  const { msg } = await searchParams;
  const ai = programAiConfigured();
  const cards = await Promise.all(
    ORDER.map(async (show) => {
      const date = await nextAirDate(show);
      const ep = await db.episode.findUnique({ where: { airDate: date }, include: { topics: { select: { script: true } } } });
      return { show, date, topics: ep?.topics.length ?? 0, written: ep?.topics.filter((t) => t.script).length ?? 0 };
    }),
  );
  const past = await db.episode.findMany({ orderBy: { airDate: "desc" }, take: 12, include: { _count: { select: { topics: true } } } });

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="This week's programs" am="የሳምንቱ ፕሮግራሞች" />
      {msg && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</p>}
      {!ai && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          The buttons need a free GEMINI_API_KEY (from aistudio.google.com) in your hosting settings (Vercel → Settings → Environment Variables), then a redeploy.
        </p>
      )}
      {process.env.AI_MOCK === "1" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Test mode is on: topics and scripts are samples.</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        {cards.map((c) => (
          <section key={c.show} className="card flex flex-col gap-3">
            <div>
              <h2 className="font-semibold">{SHOWS[c.show].name}</h2>
              <p className="text-sm text-brand-dark">{SHOWS[c.show].nameAm}</p>
            </div>
            <p className="text-sm"><DualDate iso={c.date} /></p>
            <p className="text-sm text-slate-600">{BLURB[c.show]}</p>
            <div className="mt-auto space-y-2">
              {c.topics > 0 && (
                <Link href={`/program/${c.date}`} className="flex items-center justify-between rounded-lg border-2 border-brand bg-brand-soft p-3 text-sm font-semibold text-brand-dark">
                  <span>📄 Read the program text</span>
                  <Badge tone={c.written === c.topics ? "green" : "amber"}>{c.written}/{c.topics} written</Badge>
                </Link>
              )}
              <PrepareButton show={c.show} label={c.topics ? "Prepare again" : "Prepare this week's program"} disabled={!ai} />
            </div>
          </section>
        ))}
      </div>
      {past.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Earlier programs</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {past.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                <Link className="min-w-0" href={`/program/${e.airDate}`}>
                  <span className="block font-medium hover:underline">{SHOWS[e.show as ShowCode]?.name ?? e.show} <span className="font-normal text-slate-500">· {e._count.topics} topics</span></span>
                  <span className="block text-slate-500"><DualDate iso={e.airDate} /></span>
                </Link>
                <span className="flex items-center gap-2">
                <Link className="btn-ghost !px-3 !py-1.5" href={`/program/${e.airDate}`}>Open</Link>
                <form action={deleteEpisode}>
                  <input type="hidden" name="date" value={e.airDate} />
                  <ConfirmButton className="btn-ghost !px-3 !py-1.5 !text-red-700" message={`Delete the program of ${e.airDate} with its topics and scripts? Ad bookings on that day are kept.`}>
                    🗑 Delete
                  </ConfirmButton>
                </form>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
