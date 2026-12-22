import Link from "next/link";
import { db } from "@/lib/db";
import { todayIso } from "@/lib/dates";
import { contractStatus } from "@/lib/contracts";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export default async function PartnersPage() {
  await requireStaff();
  const today = todayIso();
  const partners = await db.partner.findMany({
    orderBy: { name: "asc" },
    include: { contacts: true, contracts: true, _count: { select: { bookings: true } } },
  });
  return (
    <div>
      <PageHeader title="Partners" am="አጋሮች" action={
          <div className="flex flex-wrap gap-2">
            <Link className="btn-ghost" href="/partner-logins">Partner logins (username and password)</Link>
            <Link className="btn" href="/partners/new">+ New partner</Link>
          </div>
        } />
      {partners.length === 0 ? (
        <Empty>No partners yet. Add your first partner to start booking ads.</Empty>
      ) : (
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr><th>Partner</th><th>Sector</th><th>Main contact</th><th>Contracts</th><th>Spots booked</th></tr>
            </thead>
            <tbody>
              {partners.map((p) => {
                const active = p.contracts.filter((c) => c.startDate <= today && c.endDate >= today);
                const soonest = active.sort((a, b) => a.endDate.localeCompare(b.endDate)).at(0);
                const status = soonest ? contractStatus(soonest, today) : null;
                return (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/partners/${p.id}`} className="font-semibold hover:underline">{p.name}</Link>
                      {p.nameAm && <span className="block text-xs text-slate-500">{p.nameAm}</span>}
                    </td>
                    <td>{p.sector ?? "—"}</td>
                    <td>
                      {p.contacts[0]?.name ?? "—"}
                      {p.contacts[0]?.phone && <span className="block text-xs text-slate-500">{p.contacts[0].phone}</span>}
                    </td>
                    <td>{status ? <Badge tone={status.tone}>{status.label}</Badge> : <Badge>None active</Badge>}</td>
                    <td>{p._count.bookings}</td>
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
