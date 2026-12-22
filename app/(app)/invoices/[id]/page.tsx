import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { invoiceState } from "@/lib/invoices";
import { Badge } from "@/components/ui";
import { PrintButton } from "@/components/print/PrintButton";
import { InvoiceDocument } from "@/components/print/InvoiceDocument";
import { deleteInvoice, markSent, recordPayment } from "../actions";
import { requireStaff } from "@/lib/auth";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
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

      <InvoiceDocument inv={inv} paid={paid} />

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
