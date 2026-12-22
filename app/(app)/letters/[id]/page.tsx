import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { LetterDocument } from "@/components/print/LetterDocument";
import { PrintButton } from "@/components/print/PrintButton";
import { LetterFields } from "../LetterFields";
import { deleteLetter, updateLetter } from "../actions";
import { requireStaff } from "@/lib/auth";

export default async function LetterPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const l = await db.letter.findUnique({ where: { id } });
  if (!l) notFound();
  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap gap-2">
        <Link className="btn-ghost" href="/letters">← Letters</Link>
        <PrintButton />
      </div>
      <LetterDocument l={l} />
      <details className="no-print card max-w-3xl">
        <summary className="cursor-pointer font-semibold">Edit this letter</summary>
        <form action={updateLetter} className="mt-4 space-y-4">
          <input type="hidden" name="id" value={l.id} />
          <LetterFields l={l} />
          <button className="btn">Save changes</button>
        </form>
        <form action={deleteLetter} className="mt-4 border-t border-slate-100 pt-4">
          <input type="hidden" name="id" value={l.id} />
          <button className="btn-danger">Delete letter</button>
        </form>
      </details>
    </div>
  );
}
