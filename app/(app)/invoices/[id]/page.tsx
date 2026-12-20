import Image from "next/image";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatGregorian, todayIso } from "@/lib/dates";
import { formatEthiopian } from "@/lib/ethiopian";
import { formatEtb } from "@/lib/money";
import { invoiceState } from "@/lib/invoices";
import { COMPANY } from "@/lib/company";
import { Badge } from "@/components/ui";
import { PrintButton } from "./PrintButton";
import { deleteInvoice, markSent, recordPayment } from "../actions";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const today = todayIso();
  const inv = await db.invoice.findUnique({
    where: { id },
    include: { partner: true, contract: true, lines: true, payments: { orderBy: { date: "asc" } } },
  });
  if (!inv) notFound();
  const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
  const st = invoiceState(inv, paid, today);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Badge tone={st === "PAID" ? "green" : st === "OVERDUE" ? "red" : st === "DRAFT" ? "slate" : "amber"}>{st}</Badge>
        <PrintButton />
        {inv.status === "DRAFT" && (
          <form action={markSent}>
            <input type="hidden" name="id" value={inv.id} />
            <button className="btn">Mark as sent and notify partner</button>
          </form>
        )}
        {inv.status === "DRAFT" && inv.payments.length === 0 && (
          <form action={deleteInvoice}>
            <input type="hidden" name="id" value={inv.id} />
            <button className="btn-danger">Delete draft</button>
          </form>
        )}
      </div>

      <article className="card !p-8 print:border-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-gold pb-4">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Linkin’ Jam logo" width={90} height={69} />
            <div>
              <p className="text-2xl font-bold leading-none">
                Linkin’ <span className="text-brand">Jam</span>
              </p>
              <p className="text-[11px] tracking-[0.3em] text-slate-600">RADIO PROGRAM</p>
              <p className="mt-1 text-xs tracking-wider text-slate-500">{COMPANY.name.toUpperCase()}</p>
              <p className="text-xs text-brand-dark">{COMPANY.nameAm}</p>
            </div>
          </div>
          <div className="text-right text-xs text-slate-600">
            {COMPANY.address.map((l) => <p key={l}>{l}</p>)}
            {COMPANY.phones.map((l) => <p key={l}>{l}</p>)}
            {COMPANY.tin && <p>TIN {COMPANY.tin}</p>}
            {COMPANY.vatNumber && <p>VAT {COMPANY.vatNumber}</p>}
          </div>
        </header>

        <div className="mt-6 flex flex-wrap justify-between gap-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">Bill to / ለ</p>
            <p className="font-semibold">{inv.partner.name}</p>
            {inv.partner.nameAm && <p>{inv.partner.nameAm}</p>}
            {inv.partner.address && <p className="text-sm">{inv.partner.address}</p>}
            {inv.partner.tin && <p className="text-sm">TIN {inv.partner.tin}</p>}
            {inv.partner.vatNumber && <p className="text-sm">VAT {inv.partner.vatNumber}</p>}
          </div>
          <div className="text-sm">
            <p className="text-2xl font-bold">INVOICE / ደረሰኝ</p>
            <p>No. <strong>{inv.number}</strong></p>
            <p>Issued: {formatGregorian(inv.issueDate)} ({formatEthiopian(inv.issueDate)})</p>
            <p>Due: {formatGregorian(inv.dueDate)} ({formatEthiopian(inv.dueDate)})</p>
            <p>Contract: {inv.contract.title}</p>
          </div>
        </div>

        <table className="table mt-6">
          <thead>
            <tr><th>Description</th><th className="text-right">Qty</th><th className="text-right">Unit price</th><th className="text-right">Amount</th></tr>
          </thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.description}</td>
                <td className="text-right">{l.quantity}</td>
                <td className="text-right">{formatEtb(l.unitPrice)}</td>
                <td className="text-right">{formatEtb(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{formatEtb(inv.subtotal)}</span></div>
          <div className="flex justify-between"><span>VAT 15%</span><span>{formatEtb(inv.vat)}</span></div>
          <div className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold"><span>Total</span><span>{formatEtb(inv.total)}</span></div>
          {paid > 0 && (
            <>
              <div className="flex justify-between text-emerald-700"><span>Paid</span><span>{formatEtb(paid)}</span></div>
              <div className="flex justify-between font-semibold"><span>Balance</span><span>{formatEtb(Math.max(0, inv.total - paid))}</span></div>
            </>
          )}
        </div>
        <footer className="mt-10 border-t border-slate-200 pt-3 text-center text-xs italic text-brand">
          “{COMPANY.tagline}”
        </footer>
      </article>

      <section className="no-print card">
        <h2 className="mb-3 font-semibold">Payments</h2>
        {inv.payments.length > 0 && (
          <table className="table mb-4">
            <tbody>
              {inv.payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.date}</td>
                  <td>{p.method}</td>
                  <td>{p.reference}</td>
                  <td className="text-right">{formatEtb(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {st !== "PAID" && (
          <form action={recordPayment} className="grid gap-3 sm:grid-cols-5">
            <input type="hidden" name="id" value={inv.id} />
            <input className="input" name="amount" inputMode="decimal" placeholder="Amount ETB" defaultValue={((inv.total - paid) / 100).toFixed(2)} />
            <input className="input" name="date" type="date" defaultValue={today} />
            <select className="input" name="method" defaultValue="BANK">
              <option value="BANK">Bank transfer</option>
              <option value="TELEBIRR">telebirr</option>
              <option value="CHAPA">Chapa</option>
              <option value="CASH">Cash</option>
              <option value="CHEQUE">Cheque</option>
            </select>
            <input className="input" name="reference" placeholder="Reference" />
            <button className="btn-ghost">Record payment</button>
          </form>
        )}
      </section>
    </div>
  );
}
