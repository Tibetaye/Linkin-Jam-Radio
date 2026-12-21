import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { ContractDocument } from "@/components/print/ContractDocument";
import { PrintButton } from "@/components/print/PrintButton";

export default async function ContractDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await db.contract.findUnique({ where: { id }, include: { partner: true } });
  if (!c) notFound();
  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap gap-2">
        <Link className="btn-ghost" href={`/contracts/${c.id}`}>← Back to the contract</Link>
        <PrintButton />
      </div>
      <ContractDocument c={c} />
    </div>
  );
}
