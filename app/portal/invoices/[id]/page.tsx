import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePartnerReady } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { invoiceState } from "@/lib/invoices";
import { Badge } from "@/components/ui";
import { PrintButton } from "@/components/print/PrintButton";
import { InvoiceDocument } from "@/components/print/InvoiceDocument";

export const dynamic = "force-dynamic";

export default async function PortalInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePartnerReady();
  const { id } = await params;
  const today = todayIso();
  const inv = await db.invoice.findUnique({
    where: { id },
    include: { partner: true, contract: true, lines: true, payments: { orderBy: { date: "asc" } } },
  });
  // A partner sees only their own invoices, and only once they have been sent.
  if (!inv || inv.partnerId !== user.partnerId || inv.status === "DRAFT") notFound();
  const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
  const st = invoiceState(inv, paid, today);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link className="btn-ghost" href="/portal#invoices">← Back</Link>
        <Badge tone={st === "PAID" ? "green" : st === "OVERDUE" ? "red" : "amber"}>{st}</Badge>
        <PrintButton />
      </div>
      <InvoiceDocument inv={inv} paid={paid} />
      {inv.payments.length > 0 && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Payments received</h2>
          <table className="table">
            <tbody>
              {inv.payments.map((p) => (
                <tr key={p.id}>
                  <td>{p.date}</td>
                  <td>{p.method}</td>
                  <td className="text-right">{formatEtb(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
