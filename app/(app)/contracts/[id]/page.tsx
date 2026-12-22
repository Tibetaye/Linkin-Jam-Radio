import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { addDays, formatGregorian, startOfWeek, todayIso } from "@/lib/dates";
import { installmentCount, installmentDates } from "@/lib/autoInvoice";
import { formatEtb } from "@/lib/money";
import { contractStatus, packageBalance, PRICING_LABELS } from "@/lib/contracts";
import { Badge, PageHeader } from "@/components/ui";
import { ContractFields } from "../ContractFields";
import { autoBookAction, deleteContract, invoiceAction, updateContract } from "../actions";
import { requireStaff } from "@/lib/auth";

function monthBounds(iso: string) {
  const [y, m] = iso.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return { first, last: addDays(next, -1) };
}

export default async function ContractPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ msg?: string; err?: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const { msg, err } = await searchParams;
  const today = todayIso();
  const c = await db.contract.findUnique({
    where: { id },
    include: { partner: true, bookings: true, invoices: { orderBy: { issueDate: "desc" } } },
  });
  if (!c) notFound();
  const st = contractStatus(c, today);
  const bal = packageBalance(c, c.bookings);
  const aired = c.bookings.filter((b) => b.status === "AIRED").length;
  const uninvoiced = c.bookings.filter((b) => b.status === "AIRED" && !b.invoiceId).length;
  const { first, last } = monthBounds(today);
  const fromDefault = startOfWeek(today) < c.startDate ? c.startDate : startOfWeek(today);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={c.title}
        am={c.partner.name}
        action={
          <div className="flex flex-wrap gap-2">
            <Link className="btn" href={`/contracts/${c.id}/document`}>Contract on letterhead (print or PDF)</Link>
            <Link className="btn-ghost" href={`/partners/${c.partnerId}`}>← {c.partner.name}</Link>
          </div>
        }
      />
      {msg && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{msg}</p>}
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="card"><p className="label">Status</p><Badge tone={st.tone}>{st.label}</Badge></div>
        <div className="card"><p className="label">Pricing</p><p className="font-semibold">{PRICING_LABELS[c.pricingModel]}</p></div>
        <div className="card"><p className="label">Spots aired</p><p className="font-semibold">{aired}</p></div>
        <div className="card">
          <p className="label">{c.pricingModel === "PACKAGE" ? "Package spots left" : "Aired, not invoiced"}</p>
          <p className="font-semibold">{c.pricingModel === "PACKAGE" ? `${bal.remaining} of ${bal.bought}` : uninvoiced}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form action={autoBookAction} className="card space-y-3">
          <h2 className="font-semibold">Book spots automatically</h2>
          <p className="text-sm text-slate-600">
            Fills {c.spotsPerWeek} free slot{c.spotsPerWeek === 1 ? "" : "s"} a week across this contract’s shows, spread over different breaks.
          </p>
          <input type="hidden" name="id" value={c.id} />
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">From</label><input className="input" type="date" name="from" defaultValue={fromDefault} /></div>
            <div><label className="label">To</label><input className="input" type="date" name="to" defaultValue={addDays(fromDefault, 27) > c.endDate ? c.endDate : addDays(fromDefault, 27)} /></div>
          </div>
          <input className="input" name="adTitle" placeholder="Ad title (optional)" />
          <button className="btn">Book spots</button>
        </form>

        <form action={invoiceAction} className="card space-y-3">
          <h2 className="font-semibold">Invoices</h2>
          <p className="text-sm text-slate-600">
            Invoices are created automatically as drafts.{" "}
            {c.pricingModel === "PER_SPOT" && "The spots that aired are billed at the end of each month."}
            {c.pricingModel === "PACKAGE" &&
              (installmentCount(c) > 1
                ? `The package is billed in ${installmentCount(c)} installments: ${installmentDates(c).map((d) => formatGregorian(d)).join(" and ")}.`
                : "The package is billed as soon as the contract is saved.")}
            {c.pricingModel === "MONTHLY" && `The monthly fee of ${formatEtb(c.monthlyFee)} is billed at the start of each month.`}{" "}
            {c.pricesIncludeVat ? "Prices include 15% VAT." : "15% VAT is added."}
          </p>
          <p className="text-xs text-slate-500">To bill something extra now, choose a period and press the button.</p>
          <input type="hidden" name="id" value={c.id} />
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Period start</label><input className="input" type="date" name="periodStart" defaultValue={first} /></div>
            <div><label className="label">Period end</label><input className="input" type="date" name="periodEnd" defaultValue={last} /></div>
          </div>
          <button className="btn-ghost">Create invoice now</button>
          {c.invoices.length > 0 && (
            <ul className="text-sm">
              {c.invoices.map((inv) => (
                <li key={inv.id}>
                  <Link className="hover:underline" href={`/invoices/${inv.id}`}>{inv.number}</Link> · {formatEtb(inv.total)}
                </li>
              ))}
            </ul>
          )}
        </form>
      </div>

      <section className="card">
        <h2 className="mb-4 font-semibold">Contract terms</h2>
        <form action={updateContract} className="space-y-4">
          <input type="hidden" name="id" value={c.id} />
          <ContractFields c={c} />
          <button className="btn">Save changes</button>
        </form>
        <form action={deleteContract} className="mt-6 border-t border-slate-100 pt-4">
          <input type="hidden" name="id" value={c.id} />
          <button className="btn-danger">Delete contract and its bookings</button>
        </form>
      </section>
    </div>
  );
}
