import Link from "next/link";
import { db } from "@/lib/db";
import { addDays, daysBetween, formatGregorian, startOfWeek, todayIso } from "@/lib/dates";
import { BREAKS, POSITIONS, SHOW_ORDER, SHOWS, type ShowCode } from "@/lib/shows";
import { ChartHover } from "./ChartHover";
import { C, ChartCard, compactBirr, fullBirr, HBars, Legend } from "./kit";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SLOTS_PER_SHOW = BREAKS.length * POSITIONS.length;

function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1);
}

export async function HomeCharts() {
  const today = todayIso();
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const monthKeys = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (5 - i));
    return d.toISOString().slice(0, 7);
  });

  const [invoices, weekBookings, contracts, briefs, satEpisode] = await Promise.all([
    db.invoice.findMany({ where: { status: { not: "DRAFT" } }, include: { payments: true, partner: true } }),
    db.booking.findMany({ where: { airDate: { gte: weekStart, lte: weekEnd }, status: { not: "MISSED" } } }),
    db.contract.findMany({ where: { endDate: { gte: addDays(today, -30) } }, include: { partner: true }, orderBy: { endDate: "asc" } }),
    db.adBrief.findMany({
      include: { scripts: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true, audio: { select: { id: true } } } } },
    }),
    db.episode.findFirst({ where: { show: "SAT" }, orderBy: { airDate: "desc" }, include: { topics: true } }),
  ]);

  // 1. Money by month: paid and still unpaid, stacked, so the unpaid part stands out.
  const months = monthKeys.map((k) => ({ key: k, paid: 0, unpaid: 0 }));
  const byPartner = new Map<string, { name: string; total: number }>();
  for (const inv of invoices) {
    const paid = Math.min(inv.total, inv.payments.reduce((s, p) => s + p.amount, 0));
    const m = months.find((x) => x.key === inv.issueDate.slice(0, 7));
    if (m) { m.paid += paid; m.unpaid += inv.total - paid; }
    const e = byPartner.get(inv.partnerId) ?? { name: inv.partner.name, total: 0 };
    e.total += inv.total;
    byPartner.set(inv.partnerId, e);
  }
  const yMax = niceMax(Math.max(...months.map((m) => m.paid + m.unpaid)));
  const ticks = [0, yMax / 2, yMax];
  const monthLabel = (k: string) => `${MONTHS[Number(k.slice(5)) - 1]}${k.slice(5) === "01" ? ` ${k.slice(0, 4)}` : ""}`;
  const unpaidTotal = months.reduce((s, m) => s + m.unpaid, 0);

  // 2. This week's ad slots, per show.
  const shows = SHOW_ORDER.map((s) => ({ code: s, booked: weekBookings.filter((b) => b.show === s).length }));
  const booked = shows.reduce((s, x) => s + x.booked, 0);
  const capacity = SLOTS_PER_SHOW * shows.length;
  const pct = Math.round((booked / capacity) * 100);

  // 3. Contracts on a timeline: 2 months back to 4 months ahead.
  const from = addDays(today, -60);
  const to = addDays(today, 120);
  const span = daysBetween(from, to);
  const pos = (iso: string) => Math.min(100, Math.max(0, (daysBetween(from, iso < from ? from : iso > to ? to : iso) / span) * 100));
  const tl = contracts.filter((c) => c.startDate <= to).slice(0, 8).map((c) => {
    const left = daysBetween(today, c.endDate);
    return { c, renew: left >= 0 && left <= 30, ended: left < 0, left };
  });
  const renewCount = tl.filter((t) => t.renew).length;
  const axisMonths: { label: string; at: number }[] = [];
  for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); ; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > to) break;
    if (iso >= from) axisMonths.push({ label: MONTHS[d.getUTCMonth()], at: pos(iso) });
  }

  // 4. Top partners by money invoiced.
  const top = [...byPartner.values()].sort((a, b) => b.total - a.total).slice(0, 5);

  // 5. Ad production pipeline.
  const stages = [
    { key: "BRIEF", label: "Information received" },
    { key: "SCRIPT", label: "Script written" },
    { key: "AUDIO", label: "Audio produced" },
    { key: "SENT", label: "Waiting for partner" },
    { key: "CHANGES", label: "Changes requested" },
    { key: "APPROVED", label: "Approved, ready to air" },
  ];
  const stageOf = (b: (typeof briefs)[number]) => {
    const s = b.scripts[0];
    if (!s) return "BRIEF";
    if (s.status === "APPROVED" || s.status === "SENT" || s.status === "CHANGES") return s.status;
    return s.audio ? "AUDIO" : "SCRIPT";
  };
  const pipeline = stages.map((s) => ({ label: s.label, value: briefs.filter((b) => stageOf(b) === s.key).length }));

  // 6. Saturday news mix against the 25 / 25 / 50 target.
  const regions = [
    { key: "ETHIOPIA", label: "Ethiopia", color: C.orange, target: 25 },
    { key: "AFRICA", label: "Africa", color: C.blue, target: 25 },
    { key: "WORLD", label: "International", color: C.aqua, target: 50 },
  ];
  const withRegion = satEpisode?.topics.filter((t) => t.region) ?? [];
  const mix = regions.map((r) => {
    const n = withRegion.filter((t) => t.region === r.key).length;
    return { ...r, n, share: withRegion.length ? Math.round((n / withRegion.length) * 100) : 0 };
  });

  return (
    <div className="grid gap-4 lg:grid-cols-6 lg:items-start [&>*]:min-w-0">
      <ChartCard
        className="lg:col-span-4"
        title="Money in, by month"
        am="ገቢ በወር"
        subtitle={`Invoiced in the last 6 months, split into paid and still unpaid. ${unpaidTotal ? `${fullBirr(unpaidTotal)} is still unpaid.` : "Everything is paid."}`}
        table={{ head: ["Month", "Paid (birr)", "Unpaid (birr)"], rows: months.map((m) => [monthLabel(m.key), Math.round(m.paid / 100).toLocaleString("en-US"), Math.round(m.unpaid / 100).toLocaleString("en-US")]) }}
      >
        <Legend items={[{ label: "Paid", color: C.blue }, { label: "Unpaid", color: C.orange }]} />
        <ChartHover className="mt-4">
          <div className="relative ml-10 h-56">
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 h-px" style={{ bottom: `${(t / yMax) * 100}%`, background: t === 0 ? C.axis : C.grid }}>
                <span className="absolute -left-10 w-8 -translate-y-1/2 text-right text-[11px] tabular-nums text-slate-500">{compactBirr(t)}</span>
              </div>
            ))}
            <div className="absolute inset-0 flex">
              {months.map((m) => {
                const total = m.paid + m.unpaid;
                const h = (total / yMax) * 100;
                return (
                  <div key={m.key} className="relative flex h-full flex-1 items-end justify-center">
                    {total > 0 && (
                      <span className="absolute text-[11px] font-semibold tabular-nums text-ink" style={{ bottom: `calc(${h}% + 4px)` }}>
                        {compactBirr(total)}
                      </span>
                    )}
                    <div className="flex w-6 flex-col gap-[2px] sm:w-7" style={{ height: `${h}%` }}>
                      {m.unpaid > 0 && (
                        <div tabIndex={0} data-tip-value={fullBirr(m.unpaid)} data-tip-label={`Unpaid · ${monthLabel(m.key)}`}
                          className="rounded-t outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand/40"
                          style={{ flexGrow: m.unpaid, background: C.orange }} />
                      )}
                      {m.paid > 0 && (
                        <div tabIndex={0} data-tip-value={fullBirr(m.paid)} data-tip-label={`Paid · ${monthLabel(m.key)}`}
                          className={`outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand/40 ${m.unpaid > 0 ? "" : "rounded-t"}`}
                          style={{ flexGrow: m.paid, background: C.blue }} />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="ml-10 flex pt-2">
            {months.map((m) => <span key={m.key} className="flex-1 text-center text-[11px] text-slate-500">{monthLabel(m.key)}</span>)}
          </div>
        </ChartHover>
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title="Ad slots this week"
        am="የዚህ ሳምንት ቦታዎች"
        subtitle={`${formatGregorian(weekStart)} to ${formatGregorian(weekEnd)} · ${SLOTS_PER_SHOW} one-minute slots per show`}
        table={{ head: ["Show", "Booked", "Open"], rows: shows.map((s) => [SHOWS[s.code as ShowCode].name, s.booked, SLOTS_PER_SHOW - s.booked]) }}
      >
        <p className="text-5xl font-bold leading-none text-ink">{pct}%</p>
        <p className="mt-1 text-sm text-slate-600">sold · {booked} of {capacity} slots, {capacity - booked} still open</p>
        <ChartHover className="mt-5">
          <ul className="space-y-4">
            {shows.map((s) => (
              <li key={s.code}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-slate-600">{SHOWS[s.code as ShowCode].name}</span>
                  <span className="font-semibold tabular-nums">{s.booked}/{SLOTS_PER_SHOW}</span>
                </div>
                <div tabIndex={0} data-tip-value={`${s.booked} of ${SLOTS_PER_SHOW} booked`} data-tip-label={`${SHOWS[s.code as ShowCode].name} · ${SLOTS_PER_SHOW - s.booked} open`}
                  className="h-2.5 overflow-hidden rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand/40" style={{ background: C.track }}>
                  <div className="h-full rounded-full" style={{ width: `${(s.booked / SLOTS_PER_SHOW) * 100}%`, background: C.orange }} />
                </div>
              </li>
            ))}
          </ul>
        </ChartHover>
        <Link href="/calendar" className="mt-4 inline-block text-xs font-medium text-brand-dark hover:underline">Open the ad calendar →</Link>
      </ChartCard>

      <ChartCard
        className="lg:col-span-4"
        title="Contracts timeline"
        am="የውሎች የጊዜ ሰሌዳ"
        subtitle={renewCount ? `${renewCount} contract${renewCount > 1 ? "s end" : " ends"} within 30 days: time to talk about renewal.` : "No contract ends in the next 30 days."}
        table={{ head: ["Partner", "Contract", "Start", "End"], rows: tl.map((t) => [t.c.partner.name, t.c.title, t.c.startDate, t.c.endDate]) }}
      >
        {tl.length === 0 ? (
          <p className="text-sm text-slate-500">No current contracts.</p>
        ) : (
          <ChartHover>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-[38%] right-0">
                {axisMonths.map((m) => <span key={m.label + m.at} className="absolute inset-y-0 w-px" style={{ left: `${m.at}%`, background: C.grid }} />)}
                <span className="absolute inset-y-0 border-l-[1.5px] border-dashed border-slate-500" style={{ left: `${pos(today)}%` }} />
              </div>
              <ul className="relative space-y-2.5">
                {tl.map(({ c, renew, ended, left }) => (
                  <li key={c.id} className="flex items-center">
                    <Link href={`/contracts/${c.id}`} className="w-[38%] truncate pr-3 text-xs text-slate-700 hover:underline">
                      {c.partner.name}
                      <span className="block truncate text-[10px] text-slate-500">{c.title}</span>
                    </Link>
                    <div className="relative h-5 flex-1">
                      <div
                        tabIndex={0}
                        data-tip-value={renew ? `Ends in ${left} days` : ended ? "Ended" : `${formatGregorian(c.startDate)} – ${formatGregorian(c.endDate)}`}
                        data-tip-label={`${c.partner.name} · ${c.title}`}
                        className="absolute inset-y-0 rounded outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand/40"
                        style={{ left: `${pos(c.startDate)}%`, width: `${Math.max(1, pos(c.endDate) - pos(c.startDate))}%`, background: renew ? C.warning : ended ? C.axis : C.blue }}
                      />
                      {renew && (
                        <span className="absolute top-1/2 ml-1.5 -translate-y-1/2 whitespace-nowrap text-[11px] font-semibold text-amber-800" style={{ left: `${pos(c.endDate)}%` }}>
                          ⚠ Renew
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="relative ml-[38%] mt-2 h-4 text-[11px] text-slate-500">
                {axisMonths.map((m) => <span key={m.label + m.at} className="absolute -translate-x-1/2" style={{ left: `${m.at}%` }}>{m.label}</span>)}
              </div>
              <p className="ml-[38%] mt-1 text-[11px] text-slate-500">Dashed line: today</p>
            </div>
          </ChartHover>
        )}
        <div className="mt-3">
          <Legend items={[{ label: "Running", color: C.blue }, { label: "Ends within 30 days", color: C.warning }]} />
        </div>
      </ChartCard>

      <ChartCard
        className="lg:col-span-2"
        title="Top partners"
        am="ዋና አጋሮች"
        subtitle="Total invoiced, all time"
        table={{ head: ["Partner", "Invoiced (birr)"], rows: top.map((t) => [t.name, Math.round(t.total / 100).toLocaleString("en-US")]) }}
      >
        {top.length === 0 ? <p className="text-sm text-slate-500">No invoices sent yet.</p> : (
          <ChartHover>
            <HBars rows={top.map((t) => ({ label: t.name, value: t.total }))} color={C.orange} format={fullBirr} />
          </ChartHover>
        )}
      </ChartCard>

      <ChartCard
        className="lg:col-span-3"
        title="Ads in production"
        am="በዝግጅት ላይ ያሉ ማስታወቂያዎች"
        subtitle="Where each partner ad is right now"
        table={{ head: ["Stage", "Ads"], rows: pipeline.map((p) => [p.label, p.value]) }}
      >
        <ChartHover>
          <HBars rows={pipeline} color={C.blue} format={(n) => String(n)} />
        </ChartHover>
        <Link href="/ads" className="mt-4 inline-block text-xs font-medium text-brand-dark hover:underline">Open the ad studio →</Link>
      </ChartCard>

      <ChartCard
        className="lg:col-span-3"
        title="Saturday news mix"
        am="የቅዳሜ የዜና ድብልቅ"
        subtitle={satEpisode ? `Topics for ${formatGregorian(satEpisode.airDate)} · target 25% Ethiopia, 25% Africa, 50% international` : "Target 25% Ethiopia, 25% Africa, 50% international"}
        table={{ head: ["Region", "Topics", "Share", "Target"], rows: mix.map((m) => [m.label, m.n, `${m.share}%`, `${m.target}%`]) }}
      >
        {withRegion.length === 0 ? (
          <p className="text-sm text-slate-500">Prepare this Saturday’s program to see the mix.</p>
        ) : (
          <ChartHover>
            <p className="mb-1 text-xs text-slate-600">This week</p>
            <div className="flex h-7 gap-[2px]">
              {mix.filter((p) => p.share > 0).map((p) => (
                <div key={p.key} tabIndex={0} data-tip-value={`${p.share}% · ${p.n} topic${p.n === 1 ? "" : "s"}`} data-tip-label={`${p.label} (target ${p.target}%)`}
                  className="flex items-center rounded px-2 text-xs font-semibold text-white outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-brand/40"
                  style={{ width: `${p.share}%`, background: p.color }}>
                  {p.share >= 15 ? `${p.share}%` : ""}
                </div>
              ))}
            </div>
            <p className="mb-1 mt-3 text-xs text-slate-600">Target</p>
            <div className="mb-4 flex h-2 gap-[2px]">
              {mix.map((p) => (
                <div key={p.key} tabIndex={0} data-tip-value={`${p.target}%`} data-tip-label={`${p.label} target`}
                  className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand/40" style={{ width: `${p.target}%`, background: p.color }} />
              ))}
            </div>
            <Legend items={regions.map((r) => ({ label: r.label, color: r.color }))} />
          </ChartHover>
        )}
      </ChartCard>
    </div>
  );
}
