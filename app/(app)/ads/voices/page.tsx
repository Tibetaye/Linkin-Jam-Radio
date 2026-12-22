import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { addVoice, toggleVoice } from "../actions";
import { Notice } from "../status";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function VoicesPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await requireStaff();
  const { err } = await searchParams;
  const voices = await db.voice.findMany({ orderBy: [{ active: "desc" }, { kind: "asc" }, { name: "asc" }] });
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader title="Voices" am="ድምጾች" action={<Link className="btn-ghost" href="/ads">← Ad studio</Link>} />
      <Notice err={err} />
      <section className="card">
        {voices.length === 0 ? (
          <Empty>No voices yet. Add one below.</Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Name</th><th>Type</th><th>Gender</th><th>Consent</th><th></th></tr></thead>
            <tbody>
              {voices.map((v) => (
                <tr key={v.id} className={v.active ? "" : "opacity-50"}>
                  <td className="font-medium">{v.name}<span className="block text-xs font-normal text-slate-400">{v.elevenVoiceId}</span></td>
                  <td>{v.kind === "CLONED" ? <Badge tone="brand">Our voice actor</Badge> : <Badge>Stock voice</Badge>}</td>
                  <td>{v.gender}</td>
                  <td className="text-xs">{v.consentNote ?? (v.kind === "CLONED" ? "On file" : "")}</td>
                  <td>
                    <form action={toggleVoice}>
                      <input type="hidden" name="id" value={v.id} />
                      <button className="text-sm text-brand-dark hover:underline">{v.active ? "Turn off" : "Turn on"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Add a voice</h2>
        <div className="space-y-1 text-sm text-slate-600">
          <p><b>Your voice actors:</b> record each actor in ElevenLabs (Voices → Add voice → Professional voice clone, about 30 minutes of clean Amharic speech gives the best result), then copy its Voice ID here.</p>
          <p><b>Stock voices:</b> pick one from the ElevenLabs voice library that reads Amharic well, and copy its Voice ID.</p>
        </div>
        <form action={addVoice} className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Name</span><input name="name" className="input" required placeholder="e.g. Hana (warm female)" /></label>
          <label className="block"><span className="label">Voice ID (from ElevenLabs, or azure:am-ET-MekdesNeural / azure:am-ET-AmehaNeural for the free Azure voices)</span><input name="elevenVoiceId" className="input" required /></label>
          <label className="block">
            <span className="label">Gender</span>
            <select name="gender" className="input"><option value="female">Female</option><option value="male">Male</option></select>
          </label>
          <label className="block">
            <span className="label">Type</span>
            <select name="kind" className="input"><option value="CLONED">Our voice actor (cloned)</option><option value="STOCK">Stock voice</option></select>
          </label>
          <label className="block sm:col-span-2">
            <span className="label">Consent and fee note (for cloned voices)</span>
            <input name="consentNote" className="input" placeholder="e.g. Signed consent 12 Tahsas 2019, fee per spot agreed" />
          </label>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="consent" className="mt-1" />
            <span>For a cloned voice: the actor has given written consent to clone their voice for our ads, and we agreed their fee.</span>
          </label>
          <div><button className="btn">Add voice</button></div>
        </form>
      </section>
    </div>
  );
}
