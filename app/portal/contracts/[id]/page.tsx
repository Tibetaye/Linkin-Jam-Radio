import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePartnerReady } from "@/lib/auth";
import { ContractDocument } from "@/components/print/ContractDocument";
import { PrintButton } from "@/components/print/PrintButton";

export const dynamic = "force-dynamic";

export default async function PortalContractPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePartnerReady();
  const { id } = await params;
  const c = await db.contract.findUnique({ where: { id }, include: { partner: true } });
  if (!c || c.partnerId !== user.partnerId) notFound();
  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <Link className="btn-ghost" href="/portal#contracts">← Back</Link>
        <PrintButton />
      </div>
      <ContractDocument c={c} />
    </div>
  );
}
