import { PageHeader } from "@/components/ui";
import { PartnerFields } from "../PartnerFields";
import { createPartner } from "../actions";
import { requireStaff } from "@/lib/auth";

export default async function NewPartnerPage() {
  await requireStaff();
  return (
    <div className="max-w-3xl">
      <PageHeader title="New partner" am="አዲስ አጋር" />
      <form action={createPartner} className="card space-y-6">
        <PartnerFields />
        <button className="btn">Save partner</button>
      </form>
    </div>
  );
}
