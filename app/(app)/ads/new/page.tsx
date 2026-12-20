import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { createBrief } from "../actions";
import { Notice } from "../status";

export const dynamic = "force-dynamic";

export default async function NewBriefPage({ searchParams }: { searchParams: Promise<{ partner?: string; err?: string }> }) {
  const { partner, err } = await searchParams;
  const partners = await db.partner.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="New ad brief" am="አዲስ የማስታወቂያ መግለጫ" />
      <Notice err={err} />
      {partners.length === 0 ? (
        <p className="card text-sm">Add a partner first, then come back to write their ad.</p>
      ) : (
        <form action={createBrief} className="card space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="label">Partner</span>
              <select name="partnerId" className="input" defaultValue={partner} required>
                {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Campaign name</span>
              <input name="title" className="input" placeholder="e.g. Holiday offer" required />
            </label>
          </div>
          <label className="block">
            <span className="label">Main message: the one thing listeners should remember</span>
            <textarea name="message" className="input" rows={3} required />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="label">Offer (only what the partner confirmed)</span>
              <input name="offer" className="input" placeholder="e.g. 10% off school uniforms until Tir 30" />
            </label>
            <label className="block">
              <span className="label">Contact to say on air</span>
              <input name="contactLine" className="input" placeholder="Phone, address or landmark" />
            </label>
            <label className="block">
              <span className="label">Listeners to reach</span>
              <input name="audience" className="input" placeholder="e.g. young families in Shashemene" />
            </label>
            <label className="block">
              <span className="label">Tone</span>
              <input name="tone" className="input" placeholder="e.g. warm and funny" />
            </label>
            <label className="block">
              <span className="label">Style</span>
              <select name="style" className="input" defaultValue="DRAMA">
                <option value="DRAMA">Drama with characters and music</option>
                <option value="NARRATED">Narrated read over music</option>
                <option value="EITHER">Either: give me both</option>
              </select>
            </label>
            <label className="block">
              <span className="label">Words or claims to avoid</span>
              <input name="avoid" className="input" />
            </label>
          </div>
          <label className="block">
            <span className="label">Other notes</span>
            <textarea name="notes" className="input" rows={2} />
          </label>
          <label className="block">
            <span className="label">Partner’s material: brochure, price list or photos (PDF or images, 4 MB in total)</span>
            <input name="files" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp,image/gif" className="input" />
          </label>
          <button className="btn">Save brief</button>
        </form>
      )}
    </div>
  );
}
