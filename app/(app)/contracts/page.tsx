import Link from "next/link";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { formatEtb } from "@/lib/money";
import { contractStatus, PRICING_LABELS } from "@/lib/contracts";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export default async function ContractsPage() {
  await requireStaff();
  const today = todayIso();
  const contracts = await db.contract.findMany({ include: { partner: true }, orderBy: { endDate: "asc" } });
  return (
    <div>
      <PageHeader title="Contracts" am="ውሎች" action={<Link className="btn" href="/contracts/new">+ New contract</Link>} />
      {contracts.length === 0 ? (
        <Empty>No contracts yet.</Empty>
      ) : (
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr><th>Partner</th><th>Contract</th><th>Dates</th><th>Pricing</th><th>Status</th></tr>
            </thead>
            <tbody>
              {contracts.map((c) => {
                const st = contractStatus(c, today);
                const price =
                  c.pricingModel === "PER_SPOT"
                    ? `${formatEtb(c.ratePerSpot)} / spot`
                    : c.pricingModel === "PACKAGE"
                      ? `${c.packageSpots} spots, ${formatEtb(c.packagePrice)}`
                      : `${formatEtb(c.monthlyFee)} / month`;
                return (
                  <tr key={c.id}>
                    <td><Link className="hover:underline" href={`/partners/${c.partnerId}`}>{c.partner.name}</Link></td>
                    <td><Link className="font-medium hover:underline" href={`/contracts/${c.id}`}>{c.title}</Link></td>
                    <td className="text-xs">{c.startDate} → {c.endDate}</td>
                    <td>{PRICING_LABELS[c.pricingModel]}<span className="block text-xs text-slate-500">{price}</span></td>
                    <td><Badge tone={st.tone}>{st.label}</Badge></td>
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
