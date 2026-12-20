import { db } from "@/lib/db";
import { Empty, PageHeader } from "@/components/ui";
import { ContractFields } from "../ContractFields";
import { createContract } from "../actions";

export default async function NewContractPage({ searchParams }: { searchParams: Promise<{ partner?: string }> }) {
  const { partner } = await searchParams;
  const partners = await db.partner.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="max-w-3xl">
      <PageHeader title="New contract" am="አዲስ ውል" />
      {partners.length === 0 ? (
        <Empty>Add a partner first.</Empty>
      ) : (
        <form action={createContract} className="card space-y-4">
          <div>
            <label className="label" htmlFor="partnerId">Partner</label>
            <select className="input" id="partnerId" name="partnerId" defaultValue={partner}>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <ContractFields />
          <button className="btn">Save contract</button>
        </form>
      )}
    </div>
  );
}
