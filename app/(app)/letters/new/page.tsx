import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { LetterFields } from "../LetterFields";
import { createLetter } from "../actions";
import { requireStaff } from "@/lib/auth";

export default async function NewLetterPage({ searchParams }: { searchParams: Promise<{ partner?: string }> }) {
  await requireStaff();
  const { partner } = await searchParams;
  const p = partner ? await db.partner.findUnique({ where: { id: partner } }) : null;
  const to = p ? [p.nameAm || p.name, p.address].filter(Boolean).join("\n") : undefined;
  return (
    <div className="max-w-3xl">
      <PageHeader title="New letter" am="አዲስ ደብዳቤ" />
      <form action={createLetter} className="card space-y-4">
        <LetterFields to={to} />
        <button className="btn">Save and show on letterhead</button>
      </form>
    </div>
  );
}
