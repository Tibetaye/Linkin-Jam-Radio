import Link from "next/link";
import { db } from "@/lib/db";
import { Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export default async function LettersPage() {
  await requireStaff();
  const letters = await db.letter.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }] });
  return (
    <div className="max-w-4xl">
      <PageHeader title="Letters" am="ደብዳቤዎች" action={<Link className="btn" href="/letters/new">+ New letter</Link>} />
      <p className="mb-4 text-sm text-slate-600">Any correspondence, printed on the Linkin’ Jam letterhead. Open a letter to print it or save it as PDF.</p>
      {letters.length === 0 ? (
        <Empty>No letters yet.</Empty>
      ) : (
        <div className="card">
          <table className="table">
            <thead><tr><th>Date</th><th>To</th><th>Subject</th></tr></thead>
            <tbody>
              {letters.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-xs">{l.date}</td>
                  <td>{l.to.split("\n")[0]}</td>
                  <td><Link className="font-medium hover:underline" href={`/letters/${l.id}`}>{l.subject || "(no subject)"}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
