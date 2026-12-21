import { formatGregorian } from "@/lib/dates";
import { formatEthiopian } from "@/lib/ethiopian";
import { formatEtb } from "@/lib/money";
import type { Contract, Invoice, InvoiceLine, Partner } from "@prisma/client";
import { LetterheadPage } from "./Letterhead";

type Inv = Invoice & { partner: Partner; contract: Contract; lines: InvoiceLine[] };

// The invoice on the company letterhead, shared by the staff and partner views.
export function InvoiceDocument({ inv, paid }: { inv: Inv; paid: number }) {
  return (
    <LetterheadPage>
        <div className="flex flex-wrap justify-between gap-6">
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
    </LetterheadPage>
  );
}
