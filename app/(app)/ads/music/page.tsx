import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { deleteMusic } from "../actions";
import { MusicUpload } from "@/components/ads/MusicUpload";
import { MOODS, Notice } from "../status";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function MusicPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await requireStaff();
  const { err } = await searchParams;
  const tracks = await db.musicTrack.findMany({ select: { id: true, name: true, mood: true, licence: true }, orderBy: { name: "asc" } });
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Music" am="ሙዚቃ" action={<Link className="btn-ghost" href="/ads">← Ad studio</Link>} />
      <Notice err={err} />
      <section className="card">
        {tracks.length === 0 ? (
          <Empty>No music yet. Upload licensed tracks below. Each one can be used under any ad of the same mood.</Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Track</th><th>Mood</th><th>Licence</th><th>Listen</th><th></th></tr></thead>
            <tbody>
              {tracks.map((t) => (
                <tr key={t.id}>
                  <td className="font-medium">{t.name}</td>
                  <td><Badge>{t.mood}</Badge></td>
                  <td className="text-xs">{t.licence}</td>
                  <td><audio controls preload="none" src={`/api/ads/music/${t.id}`} className="h-8 w-56" /></td>
                  <td>
                    <form action={deleteMusic}>
                      <input type="hidden" name="id" value={t.id} />
                      <button className="text-sm text-red-700 hover:underline">Delete</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="card space-y-4">
        <h2 className="font-semibold">Upload music</h2>
        <p className="text-sm text-slate-600">Use only music you have the right to air: your own productions, bought licences, or royalty-free tracks. Any length works: the first 90 seconds are kept, and shorter tracks loop under the spot.</p>
        <MusicUpload moods={MOODS} />
      </section>
    </div>
  );
}
