import Link from "next/link";
import { db } from "@/lib/db";
import { addDays, formatGregorian, startOfWeek, todayIso, weekday } from "@/lib/dates";
import { formatEthiopian } from "@/lib/ethiopian";
import { BREAKS, BREAK_START_MINUTE, POSITIONS, SHOWS, parseShows, showForWeekday, type ShowCode } from "@/lib/shows";
import { Badge, PageHeader } from "@/components/ui";
import { airedAction, bookAction, missedAction, removeAction, resetAction } from "./actions";
import { requireStaff } from "@/lib/auth";

const COLORS = [
  "border-orange-300 bg-orange-50",
  "border-sky-300 bg-sky-50",
  "border-emerald-300 bg-emerald-50",
  "border-violet-300 bg-violet-50",
  "border-rose-300 bg-rose-50",
  "border-amber-300 bg-amber-50",
  "border-teal-300 bg-teal-50",
  "border-indigo-300 bg-indigo-50",
  "border-lime-300 bg-lime-50",
  "border-fuchsia-300 bg-fuchsia-50",
];

function colorFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; error?: string }>;
}) {
  await requireStaff();
  const sp = await searchParams;
  const week = startOfWeek(sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : todayIso());
  const weekEnd = addDays(week, 6);
  const days = [0, 1, 2, 3, 4, 5, 6]
    .map((i) => addDays(week, i))
    .filter((d) => showForWeekday(weekday(d)) !== null);

  const [bookings, contracts] = await Promise.all([
    db.booking.findMany({ where: { airDate: { gte: week, lte: weekEnd } }, include: { partner: true } }),
    db.contract.findMany({
      where: { startDate: { lte: weekEnd }, endDate: { gte: week } },
      include: { partner: true },
      orderBy: { partner: { name: "asc" } },
    }),
  ]);

  const total = days.length * BREAKS.length * POSITIONS.length;

  return (
    <div>
      <PageHeader
        title="Ad calendar"
        am="የማስታወቂያ ቀን መቁጠሪያ"
        action={
          <div className="flex items-center gap-2">
            <Link className="btn-ghost" href={`/calendar?week=${addDays(week, -7)}`}>← Previous</Link>
            <Link className="btn-ghost" href="/calendar">This week</Link>
            <Link className="btn-ghost" href={`/calendar?week=${addDays(week, 7)}`}>Next →</Link>
          </div>
        }
      />
      <p className="mb-4 text-sm text-slate-600">
        Week of {formatGregorian(week)} ({formatEthiopian(week)}) · {bookings.length} of {total} slots booked. Each
        show has 4 ad breaks after its 10-minute topics, with up to 3 spots of 60 seconds per break.
      </p>
      {sp.error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sp.error}</p>}

      <div className="space-y-6">
        {days.map((day) => {
          const show = showForWeekday(weekday(day)) as ShowCode;
          const eligible = contracts.filter(
            (c) => c.startDate <= day && c.endDate >= day && parseShows(c.shows).includes(show),
          );
          return (
            <section key={day} className="card">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{SHOWS[show].name}</h2>
                  <p className="text-sm text-brand-dark">{SHOWS[show].nameAm}</p>
                </div>
                <p className="text-sm text-slate-600">
                  {formatGregorian(day, true)} · {formatEthiopian(day)}
                </p>
              </div>
              <div className="space-y-3">
                {BREAKS.map((br) => (
                  <div key={br} className="grid gap-3 md:grid-cols-[110px_1fr_1fr_1fr]">
                    <div className="text-sm">
                      <p className="font-semibold">Break {br}</p>
                      <p className="text-xs text-slate-500">after topic {br}, minute {BREAK_START_MINUTE[br]}</p>
                    </div>
                    {POSITIONS.map((pos) => {
                      const b = bookings.find((x) => x.airDate === day && x.breakNo === br && x.position === pos);
                      if (b) {
                        return (
                          <div key={pos} className={`rounded-lg border p-3 text-sm ${colorFor(b.partnerId)}`}>
                            <div className="flex items-start justify-between gap-2">
                              <Link href={`/partners/${b.partnerId}`} className="font-semibold hover:underline">
                                {b.partner.name}
                              </Link>
                              {b.status === "AIRED" ? (
                                <Badge tone="green">Aired{b.airedTime ? ` ${b.airedTime}` : ""}</Badge>
                              ) : b.status === "MISSED" ? (
                                <Badge tone="red">Missed</Badge>
                              ) : (
                                <Badge tone="slate">Booked</Badge>
                              )}
                            </div>
                            {b.adTitle && <p className="text-xs text-slate-600">{b.adTitle}</p>}
                            <div className="mt-2 flex flex-wrap gap-1">
                              {b.status === "BOOKED" ? (
                                <>
                                  <form action={airedAction} className="flex gap-1">
                                    <input type="hidden" name="id" value={b.id} />
                                    <input type="hidden" name="week" value={week} />
                                    <input name="airedTime" type="time" className="input !w-24 !px-1 !py-1 text-xs" aria-label="Time aired" />
                                    <button className="btn-ghost !px-2 !py-1 text-xs">Mark aired</button>
                                  </form>
                                  <form action={missedAction}>
                                    <input type="hidden" name="id" value={b.id} />
                                    <input type="hidden" name="week" value={week} />
                                    <button className="btn-ghost !px-2 !py-1 text-xs">Missed</button>
                                  </form>
                                  <form action={removeAction}>
                                    <input type="hidden" name="id" value={b.id} />
                                    <input type="hidden" name="week" value={week} />
                                    <button className="btn-danger !px-2 !py-1 text-xs">Remove</button>
                                  </form>
                                </>
                              ) : (
                                !b.invoiceId && (
                                  <form action={resetAction}>
                                    <input type="hidden" name="id" value={b.id} />
                                    <input type="hidden" name="week" value={week} />
                                    <button className="btn-ghost !px-2 !py-1 text-xs">Undo</button>
                                  </form>
                                )
                              )}
                            </div>
                          </div>
                        );
                      }
                      return (
                        <form key={pos} action={bookAction} className="rounded-lg border border-dashed border-slate-300 p-3">
                          <input type="hidden" name="week" value={week} />
                          <input type="hidden" name="airDate" value={day} />
                          <input type="hidden" name="breakNo" value={br} />
                          <input type="hidden" name="position" value={pos} />
                          <p className="mb-1 text-xs text-slate-400">Free slot {br}.{pos}</p>
                          {eligible.length === 0 ? (
                            <p className="text-xs text-slate-400">No contract covers this show and date.</p>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <select name="contractId" className="input !py-1 text-xs" aria-label="Contract">
                                {eligible.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.partner.name} · {c.title}
                                  </option>
                                ))}
                              </select>
                              <input name="adTitle" placeholder="Ad title (optional)" className="input !py-1 text-xs" />
                              <button className="btn-ghost !py-1 text-xs">Book</button>
                            </div>
                          )}
                        </form>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
