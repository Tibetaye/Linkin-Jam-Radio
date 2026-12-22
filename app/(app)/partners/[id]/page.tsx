import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { contractStatus, packageBalance, PRICING_LABELS } from "@/lib/contracts";
import { invoiceState } from "@/lib/invoices";
import { SHOWS, type ShowCode } from "@/lib/shows";
import { Badge, DualDate, Empty, PageHeader } from "@/components/ui";
import { PartnerFields } from "../PartnerFields";
import { addContact, deleteContact, deletePartner, updatePartner } from "../actions";
import { deletePartnerLogin, togglePartnerLogin } from "../loginActions";
import { NewPartnerLogin, ResetPartnerPassword } from "../PartnerLogins";
import { appUrl } from "@/lib/appUrl";
import { requireStaff } from "@/lib/auth";

export default async function PartnerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const { saved } = await searchParams;
  const today = todayIso();
  const p = await db.partner.findUnique({
    where: { id },
    include: {
      contacts: true,
      contracts: { include: { bookings: true }, orderBy: { startDate: "desc" } },
      invoices: { include: { payments: true }, orderBy: { issueDate: "desc" } },
      bookings: { orderBy: [{ airDate: "desc" }, { breakNo: "asc" }], take: 20 },
      messages: { orderBy: { createdAt: "desc" }, take: 10 },
      briefs: { orderBy: { createdAt: "desc" }, include: { scripts: { select: { status: true } } } },
      users: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!p) notFound();
  const siteUrl = await appUrl();

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={p.name}
        am={p.nameAm ?? undefined}
        action={
          <div className="flex flex-wrap gap-2">
            <Link className="btn" href={`/contracts/new?partner=${p.id}`}>+ New contract</Link>
            <Link className="btn-ghost" href={`/letters/new?partner=${p.id}`}>+ Letter</Link>
          </div>
        }
      />
      {saved && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Saved.</p>}

      <section id="logins" className="card">
        <h2 className="font-semibold">Partner login</h2>
        <p className="mb-3 text-sm text-slate-500">
          Create a username and password and give it to the partner. They sign in at {siteUrl}/login and see only their own
          ads, airing dates, contracts, invoices, updates and weekly programs. They choose their own password the first time.
        </p>
        {p.users.length > 0 && (
          <table className="table mb-4">
            <thead>
              <tr><th>Username</th><th>Person</th><th>Last sign-in</th><th>Access</th><th /></tr>
            </thead>
            <tbody>
              {p.users.map((u) => (
                <tr key={u.id}>
                  <td className="font-mono">{u.username}</td>
                  <td>{u.name}{u.mustChangePassword && <span className="block text-xs text-slate-500">has not set own password yet</span>}</td>
                  <td className="text-xs">{u.lastLoginAt ? u.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") : "never"}</td>
                  <td>
                    <form action={togglePartnerLogin}>
                      <input type="hidden" name="id" value={u.id} />
                      <button className="text-xs">
                        <Badge tone={u.active ? "green" : "red"}>{u.active ? "on, turn off" : "off, turn on"}</Badge>
                      </button>
                    </form>
                  </td>
                  <td className="space-y-1">
                    <ResetPartnerPassword id={u.id} partnerName={p.name} siteUrl={siteUrl} />
                    <form action={deletePartnerLogin}>
                      <input type="hidden" name="id" value={u.id} />
                      <button className="btn-danger !px-2 !py-1 text-xs">Delete</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <NewPartnerLogin partnerId={p.id} partnerName={p.name} siteUrl={siteUrl} />
      </section>

      <section id="ads" className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Ads</h2>
          <Link className="text-sm text-brand-dark hover:underline" href={`/ads/new?partner=${p.id}`}>+ New ad brief</Link>
        </div>
        {p.briefs.length === 0 ? (
          <Empty>No ads yet.</Empty>
        ) : (
          <ul className="space-y-1 text-sm">
            {p.briefs.map((b) => {
              const approved = b.scripts.some((s) => s.status === "APPROVED");
              return (
                <li key={b.id} className="flex items-center justify-between gap-2">
                  <Link className="font-medium hover:underline" href={`/ads/${b.id}`}>{b.title}</Link>
                  {approved ? <Badge tone="green">Approved</Badge> : <Badge>{b.scripts.length} script options</Badge>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="contracts" className="card">
        <h2 className="mb-3 font-semibold">Contracts</h2>
        {p.contracts.length === 0 ? (
          <Empty>No contracts yet.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Contract</th><th>Dates</th><th>Pricing</th><th>Spots</th><th>Status</th></tr>
            </thead>
            <tbody>
              {p.contracts.map((c) => {
                const st = contractStatus(c, today);
                const bal = packageBalance(c, c.bookings);
                return (
                  <tr key={c.id}>
                    <td><Link className="font-medium hover:underline" href={`/contracts/${c.id}`}>{c.title}</Link></td>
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
                        : `${c.bookings.filter((b) => b.status === "AIRED").length} aired, ${c.spotsPerWeek}/week`}
                    </td>
                    <td><Badge tone={st.tone}>{st.label}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section id="contacts" className="card">
        <h2 className="mb-3 font-semibold">Contacts</h2>
        {p.contacts.length > 0 && (
          <table className="table mb-4">
            <thead>
              <tr><th>Name</th><th>Phone / WhatsApp</th><th>Email</th><th>Gets</th><th /></tr>
            </thead>
            <tbody>
              {p.contacts.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}<span className="block text-xs text-slate-500">{c.role}</span></td>
                  <td>{c.phone}{c.whatsapp && c.whatsapp !== c.phone && <span className="block text-xs">WA {c.whatsapp}</span>}</td>
                  <td>{c.email}</td>
                  <td className="text-xs">
                    {c.channels.split(",").join(", ")}
                    <span className="block text-slate-500">
                      {[c.receivesAirings && "airings", c.receivesInvoices && "invoices"].filter(Boolean).join(", ")}
                    </span>
                  </td>
                  <td>
                    <form action={deleteContact}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="btn-danger !px-2 !py-1 text-xs">Remove</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <form action={addContact} className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
          <input type="hidden" name="partnerId" value={p.id} />
          <input className="input" name="name" placeholder="Name" required />
          <input className="input" name="role" placeholder="Role (e.g. marketing manager)" />
          <input className="input" name="phone" placeholder="Phone +251…" />
          <input className="input" name="whatsapp" placeholder="WhatsApp number (if different)" />
          <input className="input" name="email" type="email" placeholder="Email" />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label><input type="checkbox" name="ch_whatsapp" defaultChecked /> WhatsApp</label>
            <label><input type="checkbox" name="ch_sms" /> SMS</label>
            <label><input type="checkbox" name="ch_email" defaultChecked /> Email</label>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
            <label><input type="checkbox" name="receivesAirings" defaultChecked /> Airing notices</label>
            <label><input type="checkbox" name="receivesInvoices" defaultChecked /> Invoices</label>
          </div>
          <button className="btn-ghost">+ Add contact</button>
        </form>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 font-semibold">Recent airings</h2>
          {p.bookings.length === 0 ? (
            <Empty>No spots booked yet.</Empty>
          ) : (
            <table className="table">
              <tbody>
                {p.bookings.map((b) => (
                  <tr key={b.id}>
                    <td><DualDate iso={b.airDate} /></td>
                    <td className="text-xs">{SHOWS[b.show as ShowCode].name}<span className="block">Break {b.breakNo}.{b.position}</span></td>
                    <td>
                      <Badge tone={b.status === "AIRED" ? "green" : b.status === "MISSED" ? "red" : "slate"}>
                        {b.status.toLowerCase()}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Invoices</h2>
          {p.invoices.length === 0 ? (
            <Empty>No invoices yet.</Empty>
          ) : (
            <table className="table">
              <tbody>
                {p.invoices.map((inv) => {
                  const paid = inv.payments.reduce((s, x) => s + x.amount, 0);
                  const st = invoiceState(inv, paid, today);
                  return (
                    <tr key={inv.id}>
                      <td><Link className="font-medium hover:underline" href={`/invoices/${inv.id}`}>{inv.number}</Link></td>
                      <td>{formatEtb(inv.total)}</td>
                      <td><Badge tone={st === "PAID" ? "green" : st === "OVERDUE" ? "red" : "slate"}>{st.toLowerCase()}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <h2 className="mb-3 mt-6 font-semibold">Recent messages</h2>
          {p.messages.length === 0 ? (
            <Empty>No messages yet.</Empty>
          ) : (
            <ul className="space-y-2 text-xs">
              {p.messages.map((m) => (
                <li key={m.id} className="rounded-lg bg-slate-50 p-2">
                  <Badge tone="brand">{m.channel}</Badge> <span className="text-slate-500">{m.to}</span>
                  <p className="mt-1">{m.body}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <h2 className="mb-4 font-semibold">Partner details</h2>
        <form action={updatePartner} className="space-y-6">
          <input type="hidden" name="id" value={p.id} />
          <PartnerFields p={p} />
          <button className="btn">Save changes</button>
        </form>
        <form action={deletePartner} className="mt-6 border-t border-slate-100 pt-4">
          <input type="hidden" name="id" value={p.id} />
          <button className="btn-danger">Delete partner and all their records</button>
        </form>
      </section>
    </div>
  );
}
