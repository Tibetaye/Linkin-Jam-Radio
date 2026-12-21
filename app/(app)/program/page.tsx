import Link from "next/link";
import { db } from "@/lib/db";
import { addDays, todayIso, weekday } from "@/lib/dates";
import { SHOWS, showForWeekday } from "@/lib/shows";
import { Badge, DualDate, PageHeader } from "@/components/ui";
import { programAiConfigured } from "@/lib/ai/programWriter";

export const dynamic = "force-dynamic";

export default async function ProgramPage() {
  const today = todayIso();
  const dates: string[] = [];
  for (let i = -7; i < 28; i++) {
    const d = addDays(today, i);
    if (showForWeekday(weekday(d))) dates.push(d);
  }
  const episodes = await db.episode.findMany({
    where: { airDate: { in: dates } },
    include: { topics: { select: { status: true, script: true } } },
  });
  const bookings = await db.booking.groupBy({ by: ["airDate"], where: { airDate: { in: dates } }, _count: true });
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Program studio" am="የፕሮግራም ስቱዲዮ" />
      {!programAiConfigured() && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          News search and script writing need ANTHROPIC_API_KEY in your hosting settings (Vercel → Settings → Environment Variables). You can still plan segments and write scripts by hand.
        </p>
      )}
      {process.env.AI_MOCK === "1" && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Test mode is on: news, ideas and scripts are samples.</p>
      )}
      <section className="card">
        <table className="table">
          <thead><tr><th>Date</th><th>Show</th><th>Segments</th><th>Ads booked</th><th></th></tr></thead>
          <tbody>
            {dates.map((d) => {
              const show = showForWeekday(weekday(d))!;
              const ep = episodes.find((e) => e.airDate === d);
              const ready = ep?.topics.filter((t) => t.status === "READY").length ?? 0;
              const written = ep?.topics.filter((t) => t.script).length ?? 0;
              const planned = ep?.topics.length ?? 0;
              const ads = bookings.find((b) => b.airDate === d)?._count ?? 0;
              return (
                <tr key={d} className={d < today ? "opacity-60" : ""}>
                  <td><DualDate iso={d} /></td>
                  <td>{SHOWS[show].name}<span className="block text-xs text-brand-dark">{SHOWS[show].nameAm}</span></td>
                  <td>
                    {ready === 4 ? <Badge tone="green">All 4 ready</Badge>
                      : planned ? <Badge tone="amber">{planned} planned · {written} written · {ready} ready</Badge>
                      : <Badge>Not started</Badge>}
                  </td>
                  <td>{ads} / 12</td>
                  <td><Link className="text-brand-dark hover:underline" href={`/program/${d}`}>{d === today ? "Today →" : "Open →"}</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
