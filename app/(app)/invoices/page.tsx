import Link from "next/link";
import { db } from "@/lib/db";
import { runAutoInvoicing } from "@/lib/autoInvoice";
import { todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { invoiceState } from "@/lib/invoices";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export default async function InvoicesPage() {
  await requireStaff();
  await runAutoInvoicing();
  const today = todayIso();
  const invoices = await db.invoice.findMany({
    include: { partner: true, payments: true },
    orderBy: { number: "desc" },
  });
  return (
    <div>
      <PageHeader title="Invoices" am="ደረሰኞች" />
      <p className="mb-4 text-sm text-slate-600">Create invoices from a contract’s page. Amounts are in ETB with 15% VAT.</p>
      {invoices.length === 0 ? (
        <Empty>No invoices yet.</Empty>
      ) : (
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr><th>Number</th><th>Partner</th><th>Issued</th><th>Due</th><th>Total</th><th>Paid</th><th>Status</th></tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
                const st = invoiceState(inv, paid, today);
                return (
                  <tr key={inv.id}>
                    <td><Link className="font-medium hover:underline" href={`/invoices/${inv.id}`}>{inv.number}</Link></td>
                    <td>{inv.partner.name}</td>
                    <td className="text-xs">{inv.issueDate}</td>
                    <td className="text-xs">{inv.dueDate}</td>
                    <td>{formatEtb(inv.total)}</td>
                    <td>{formatEtb(paid)}</td>
                    <td>
                      <Badge tone={st === "PAID" ? "green" : st === "OVERDUE" ? "red" : st === "DRAFT" ? "slate" : "amber"}>
                        {st.toLowerCase()}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
