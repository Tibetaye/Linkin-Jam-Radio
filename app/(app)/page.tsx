import Link from "next/link";
import { db } from "@/lib/db";
import { runAutoInvoicing } from "@/lib/autoInvoice";
import { addDays, startOfWeek, todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { invoiceState } from "@/lib/invoices";
import { SHOWS, SLOTS_PER_SHOW, type ShowCode } from "@/lib/shows";
import { HomeCharts } from "@/components/charts/HomeCharts";
import { Badge, DualDate, Empty, PageHeader, Stat } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export default async function Dashboard() {
  await requireStaff();
  await runAutoInvoicing();
  const today = todayIso();
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const in30 = addDays(today, 30);

  const [weekBookings, nextWeek, ending, invoices, pendingMessages, partnerCount] = await Promise.all([
    db.booking.findMany({ where: { airDate: { gte: weekStart, lte: weekEnd } } }),
    db.booking.findMany({
      where: { airDate: { gte: today, lte: addDays(today, 7) }, status: "BOOKED" },
      include: { partner: true },
      orderBy: [{ airDate: "asc" }, { breakNo: "asc" }, { position: "asc" }],
    }),
    db.contract.findMany({
      where: { endDate: { gte: today, lte: in30 } },
      include: { partner: true },
      orderBy: { endDate: "asc" },
    }),
    db.invoice.findMany({ include: { payments: true, partner: true } }),
    db.message.count({ where: { status: "PENDING" } }),
    db.partner.count(),
  ]);

  let outstanding = 0;
  const overdue: typeof invoices = [];
  for (const inv of invoices) {
    const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
    const state = invoiceState(inv, paid, today);
    if (state !== "PAID" && state !== "DRAFT") outstanding += inv.total - paid;
    if (state === "OVERDUE") overdue.push(inv);
  }

  const totalSlots = 3 * SLOTS_PER_SHOW;
  const upcoming = nextWeek;

  return (
    <div>
      <PageHeader title="Home" am="መነሻ" />
      <section className="mb-6" aria-label="Quick actions">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Start a task</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { href: "/program", label: "Prepare this week’s program", am: "የሳምንቱን ፕሮግራም አዘጋጅ" },
            { href: "/ads/new", label: "Make a 1-minute ad", am: "የ1 ደቂቃ ማስታወቂያ ስራ" },
            { href: "/contracts/new", label: "New sponsor contract", am: "አዲስ ውል" },
            { href: "/letters/new", label: "Write a letter", am: "ደብዳቤ ጻፍ" },
          ].map((a) => (
            <Link key={a.href} href={a.href} className="card !p-4 hover:border-brand">
              <span className="block font-semibold text-brand-dark">{a.label}</span>
              <span className="block text-xs text-slate-500">{a.am}</span>
            </Link>
          ))}
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Ad slots booked this week" value={`${weekBookings.length} / ${totalSlots}`} href="/calendar" />
        <Stat label="Partners" value={partnerCount} href="/partners" />
        <Stat label="Unpaid invoices" value={formatEtb(outstanding)} href="/invoices" tone={overdue.length ? "red" : undefined} />
        <Stat label="Messages waiting to send" value={pendingMessages} href="/messages" />
      </div>

      <div className="mt-6">
        <HomeCharts />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <section className="card">
          <h2 className="mb-3 font-semibold">Coming up in the next 7 days</h2>
          {upcoming.length === 0 ? (
            <Empty>No spots booked for the next 7 days.</Empty>
          ) : (
            <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Date</th><th>Show</th><th>Break</th><th>Partner</th></tr>
              </thead>
              <tbody>
                {upcoming.slice(0, 12).map((b) => (
                  <tr key={b.id}>
                    <td><DualDate iso={b.airDate} /></td>
                    <td>{SHOWS[b.show as ShowCode].name}</td>
                    <td>{b.breakNo}.{b.position}</td>
                    <td>{b.partner.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </section>

        <section className="card">
          <h2 className="mb-3 font-semibold">Contracts ending in the next 30 days</h2>
          {ending.length === 0 ? (
            <Empty>No contracts end in the next 30 days.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {ending.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                  <Link href={`/partners/${c.partnerId}`} className="font-medium hover:underline">
                    {c.partner.name} · {c.title}
                  </Link>
                  <Badge tone="amber">ends {c.endDate}</Badge>
                </li>
              ))}
            </ul>
          )}
          <h2 className="mb-3 mt-6 font-semibold">Overdue invoices</h2>
          {overdue.length === 0 ? (
            <Empty>No overdue invoices.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {overdue.map((inv) => (
                <li key={inv.id} className="flex items-center justify-between py-2 text-sm">
                  <Link href={`/invoices/${inv.id}`} className="font-medium hover:underline">
                    {inv.number} · {inv.partner.name}
                  </Link>
                  <Badge tone="red">due {inv.dueDate}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
