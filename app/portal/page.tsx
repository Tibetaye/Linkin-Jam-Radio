import Link from "next/link";
import { db } from "@/lib/db";
import { requirePartnerReady } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { contractStatus, packageBalance, PRICING_LABELS } from "@/lib/contracts";
import { invoiceState } from "@/lib/invoices";
import { BREAK_START_MINUTE, SHOWS, type ShowCode } from "@/lib/shows";
import { Badge, DualDate, Empty, PageHeader, Stat } from "@/components/ui";

export const dynamic = "force-dynamic";

type Line = { speaker?: string; text?: string };

const AD_STATUS: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" }> = {
  DRAFT: { label: "Being written", tone: "slate" },
  SENT: { label: "Waiting for your approval", tone: "amber" },
  CHANGES: { label: "Changes requested", tone: "red" },
  APPROVED: { label: "Approved", tone: "green" },
};

export default async function PortalHome({ searchParams }: { searchParams: Promise<{ pw?: string; sent?: string }> }) {
  const user = await requirePartnerReady();
  const { pw, sent } = await searchParams;
  const partnerId = user.partnerId;
  const today = todayIso();

  const [briefs, upcoming, recent, contracts, invoices, messages] = await Promise.all([
    db.adBrief.findMany({
      where: { partnerId },
      orderBy: { createdAt: "desc" },
      include: {
        // Only the newest version the company sent; drafts and earlier versions stay private.
        scripts: {
          where: { status: { not: "DRAFT" } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, title: true, status: true, lines: true, approvalToken: true, feedback: true, audio: { select: { durationMs: true, releasedAt: true } } },
        },
      },
    }),
    db.booking.findMany({ where: { partnerId, airDate: { gte: today } }, orderBy: [{ airDate: "asc" }, { breakNo: "asc" }], take: 30 }),
    db.booking.findMany({ where: { partnerId, airDate: { lt: today } }, orderBy: [{ airDate: "desc" }, { breakNo: "asc" }], take: 20 }),
    db.contract.findMany({ where: { partnerId }, orderBy: { startDate: "desc" }, include: { bookings: { select: { status: true } } } }),
    db.invoice.findMany({ where: { partnerId, status: { not: "DRAFT" } }, orderBy: { issueDate: "desc" }, include: { payments: true } }),
    db.message.findMany({ where: { partnerId }, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);

  // Weekly programs: the episodes in which this partner's spots air (recent and coming).
  const spotDates = [...new Set([...upcoming, ...recent].map((b) => b.airDate))];
  const episodes = await db.episode.findMany({
    where: { airDate: { in: spotDates } },
    orderBy: { airDate: "desc" },
    include: { topics: { orderBy: { position: "asc" }, select: { position: true, title: true, brief: true } } },
  });

  const owed = invoices.reduce((sum, inv) => sum + Math.max(0, inv.total - inv.payments.reduce((s, p) => s + p.amount, 0)), 0);
  const monthStart = today.slice(0, 8) + "01";
  const airedThisMonth = recent.filter((b) => b.status === "AIRED" && b.airDate >= monthStart).length;
  const next = upcoming[0];
  const awaiting = briefs.filter((b) => b.scripts[0]?.status === "SENT");

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${user.name}`} am={`እንኳን ደህና መጡ · ${user.partner.name}`} />
      {pw && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Your new password is saved.</p>}
      {sent && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Thank you. We received your information and will prepare your ad.</p>}
      {awaiting.length > 0 && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          {awaiting.length === 1 ? "One ad is" : `${awaiting.length} ads are`} waiting for your approval. See “My ads” below.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Next airing" value={next ? <span className="text-lg">{next.airDate} · {SHOWS[next.show as ShowCode]?.name}</span> : "None booked"} />
        <Stat label="Spots aired this month" value={airedThisMonth} />
        <Stat label="Balance to pay" value={formatEtb(owed)} tone={owed > 0 ? "red" : undefined} />
      </div>

      <section id="ads" className="card scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">My ads / ማስታወቂያዎቼ</h2>
          <Link className="btn-ghost" href="/portal/new-ad">+ Send information for a new ad</Link>
        </div>
        {briefs.length === 0 ? (
          <Empty>No ads yet. Send us your company information and we will write and produce your 1-minute ad.</Empty>
        ) : (
          <ul className="space-y-4">
            {briefs.map((b) => {
              const s = b.scripts[0];
              const st = s ? AD_STATUS[s.status] ?? AD_STATUS.DRAFT : { label: "Received, being written", tone: "slate" as const };
              const lines = (s?.lines as Line[] | undefined) ?? [];
              return (
                <li key={b.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{s?.title || b.title}</p>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                  {s?.audio?.releasedAt && (
                    <audio className="mt-3 w-full" controls preload="none" src={`/api/ads/audio/${s.id}?v=${s.audio.releasedAt.getTime()}`} />
                  )}
                  {s && lines.length > 0 && (
                    <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-brand-dark">Read the script</summary>
                      <ol className="mt-2 space-y-1">
                        {lines.map((l, i) => (
                          <li key={i}><span className="font-semibold">{l.speaker}:</span> {l.text}</li>
                        ))}
                      </ol>
                    </details>
                  )}
                  {s?.status === "CHANGES" && s.feedback && <p className="mt-2 text-xs text-slate-500">Your note: {s.feedback}</p>}
                  {s?.status === "SENT" && (
                    <Link className="btn mt-3" href={`/approve/${s.approvalToken}`}>Listen and approve, or ask for changes</Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="airings" className="card scroll-mt-4">
        <h2 className="mb-3 font-semibold">Airing dates / የሚተላለፍበት ቀን</h2>
        <p className="mb-3 text-xs text-slate-500">Every spot is 60 seconds on {SHOWS.TUE.name}, {SHOWS.THU.name} or {SHOWS.SAT.name}, Fana FM 103.4.</p>
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-600">Coming up</h3>
            {upcoming.length === 0 ? <Empty>No spots booked yet.</Empty> : <Airings rows={upcoming} />}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-600">Already aired</h3>
            {recent.length === 0 ? <Empty>Nothing aired yet.</Empty> : <Airings rows={recent} />}
          </div>
        </div>
      </section>

      <section id="programs" className="card scroll-mt-4">
        <h2 className="mb-1 font-semibold">Weekly programs / ሳምንታዊ ፕሮግራሞች</h2>
        <p className="mb-3 text-xs text-slate-500">The programs your ads air in, and the topic each of your spots follows.</p>
        {episodes.length === 0 ? (
          <Empty>The topics show here once the programs with your spots are prepared.</Empty>
        ) : (
          <ul className="space-y-4">
            {episodes.map((e) => {
              const mine = [...upcoming, ...recent].filter((b) => b.airDate === e.airDate);
              return (
                <li key={e.id} className="rounded-lg border border-slate-200 p-4">
                  <p className="font-medium">{SHOWS[e.show as ShowCode]?.name} · <DualDate iso={e.airDate} /></p>
                  <ol className="mt-2 space-y-1 text-sm">
                    {e.topics.map((t) => {
                      const here = mine.filter((b) => b.breakNo === t.position);
                      return (
                        <li key={t.position}>
                          <span className="font-semibold">{t.position}. {t.title}</span>
                          {here.length > 0 && (
                            <span className="ml-2"><Badge tone="brand">Your ad airs after this topic</Badge></span>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="contracts" className="card scroll-mt-4">
        <h2 className="mb-3 font-semibold">Contracts / ውሎች</h2>
        {contracts.length === 0 ? (
          <Empty>No contracts yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Contract</th><th>Dates</th><th>Pricing</th><th>Spots</th><th>Status</th></tr>
              </thead>
              <tbody>
                {contracts.map((c) => {
                  const st = contractStatus(c, today);
                  const bal = packageBalance(c, c.bookings);
                  return (
                    <tr key={c.id}>
                      <td><Link className="font-medium hover:underline" href={`/portal/contracts/${c.id}`}>{c.title}</Link></td>
                      <td className="text-xs">{c.startDate} → {c.endDate}</td>
                      <td>
                        {PRICING_LABELS[c.pricingModel]}
                        <span className="block text-xs text-slate-500">
                          {c.pricingModel === "PER_SPOT" && `${formatEtb(c.ratePerSpot)} per spot`}
                          {c.pricingModel === "PACKAGE" && `${c.packageSpots} spots for ${formatEtb(c.packagePrice)}`}
                          {c.pricingModel === "MONTHLY" && `${formatEtb(c.monthlyFee)} a month`}
                        </span>
                      </td>
                      <td className="text-xs">
                        {c.pricingModel === "PACKAGE"
                          ? `${bal.aired} aired, ${bal.remaining} left`
                          : `${c.bookings.filter((b) => b.status === "AIRED").length} aired, ${c.spotsPerWeek} a week`}
                      </td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section id="invoices" className="card scroll-mt-4">
        <h2 className="mb-3 font-semibold">Invoices / ደረሰኞች</h2>
        {invoices.length === 0 ? (
          <Empty>No invoices yet.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Invoice</th><th>Due</th><th className="text-right">Total</th><th>Status</th></tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const paid = inv.payments.reduce((s, x) => s + x.amount, 0);
                const st = invoiceState(inv, paid, today);
                return (
                  <tr key={inv.id}>
                    <td><Link className="font-medium hover:underline" href={`/portal/invoices/${inv.id}`}>{inv.number}</Link></td>
                    <td className="text-xs">{inv.dueDate}</td>
                    <td className="text-right">{formatEtb(inv.total)}</td>
                    <td><Badge tone={st === "PAID" ? "green" : st === "OVERDUE" ? "red" : "amber"}>{st.toLowerCase()}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section id="updates" className="card scroll-mt-4">
        <h2 className="mb-3 font-semibold">Updates / መልዕክቶች</h2>
        {messages.length === 0 ? (
          <Empty>No updates yet.</Empty>
        ) : (
          <ul className="space-y-2 text-sm">
            {messages.map((m) => (
              <li key={m.id} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">{m.createdAt.toISOString().slice(0, 10)}</p>
                <p>{m.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Airings({ rows }: { rows: { id: string; airDate: string; show: string; breakNo: number; position: number; status: string; adTitle: string | null; airedTime: string | null }[] }) {
  return (
    <table className="table">
      <tbody>
        {rows.map((b) => (
          <tr key={b.id}>
            <td><DualDate iso={b.airDate} /></td>
            <td className="text-xs">
              {SHOWS[b.show as ShowCode]?.name}
              <span className="block text-slate-500">
                {b.airedTime ? `aired ${b.airedTime}` : `about ${BREAK_START_MINUTE[b.breakNo] ?? "?"} min into the show`}
              </span>
              {b.adTitle && <span className="block">{b.adTitle}</span>}
            </td>
            <td>
              <Badge tone={b.status === "AIRED" ? "green" : b.status === "MISSED" ? "red" : "slate"}>
                {b.status === "BOOKED" ? "booked" : b.status.toLowerCase()}
              </Badge>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
