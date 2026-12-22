import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ads/SubmitButton";
import { aiConfigured } from "@/lib/ai/scriptWriter";
import { createBrief, createFromAudio } from "../actions";
import { Notice } from "../status";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";
// Saving the upload also writes the script with Claude, which can take a minute or two.
export const maxDuration = 300;

export default async function NewBriefPage({ searchParams }: { searchParams: Promise<{ partner?: string; err?: string }> }) {
  await requireStaff();
  const { partner, err } = await searchParams;
  const partners = await db.partner.findMany({ orderBy: { name: "asc" } });
  const earlier = await db.adBrief.findMany({
    where: { files: { some: {} } },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, partnerId: true, partner: { select: { name: true } }, files: { select: { name: true } } },
  });
  const shown = partner ? [...earlier.filter((b) => b.partnerId === partner), ...earlier.filter((b) => b.partnerId !== partner)] : earlier;
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Upload partner information" am="የአጋር መረጃ ይጫኑ" />
      <Notice err={err} />
      {!aiConfigured() && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Writing the script needs a free GEMINI_API_KEY (from aistudio.google.com) in the hosting settings.</p>}
      <form action={createBrief} className="card space-y-4">
        {shown.length > 0 && (
          <label className="block">
            <span className="label">Use documents you uploaded before (no need to upload them again)</span>
            <select name="reuseBrief" className="input" defaultValue={partner ? (shown.find((b) => b.partnerId === partner)?.id ?? "") : ""}>
              <option value="">None: I&apos;ll upload new material</option>
              {shown.map((b) => (
                <option key={b.id} value={b.id}>{b.partner.name} · {b.title}: {b.files.map((f) => f.name).join(", ")}</option>
              ))}
            </select>
          </label>
        )}
        <label className="block">
          <span className="label">{shown.length ? "Add new material (optional)" : "Partner's detailed information"}: profile, brochure: profile, brochure, price list, flyer or photos (PDF, Word, text or images, 4 MB in total)</span>
          <input name="files" type="file" multiple accept="application/pdf,.docx,text/plain,image/jpeg,image/png,image/webp,image/gif" className="input" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="label">Partner</span>
            <select name="partnerId" className="input" defaultValue={partner ?? ""}>
              <option value="">New partner (type the name →)</option>
              {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">New partner name</span>
            <input name="newPartner" className="input" placeholder="Only if not in the list" />
          </label>
        </div>
        <label className="block">
          <span className="label">What should the ad say? Offer, products, anything not in the documents</span>
          <textarea name="message" className="input" rows={4} placeholder="e.g. New branch opening at Piassa, 10% off all week" />
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="label">Contact to say on air</span>
            <input name="contactLine" className="input" placeholder="Phone or address" />
          </label>
          <label className="block">
            <span className="label">Style</span>
            <select name="style" className="input" defaultValue="DRAMA">
              <option value="DRAMA">Drama with characters</option>
              <option value="NARRATED">Narrated read</option>
              <option value="EITHER">Let the writer choose</option>
            </select>
          </label>
          <label className="block">
            <span className="label">Ad name</span>
            <input name="title" className="input" placeholder="e.g. Holiday offer" />
          </label>
        </div>
        <SubmitButton pending="Reading the material and writing the script… (1–2 minutes)" disabled={!aiConfigured()}>
          Upload, extract the key facts and write the 1-minute script
        </SubmitButton>
      </form>

      <form id="audio" action={createFromAudio} className="card scroll-mt-4 space-y-4">
        <div>
          <h2 className="font-semibold">Already have a finished audio ad? / የተዘጋጀ ማስታወቂያ</h2>
          <p className="text-sm text-slate-600">For an earlier 1-minute mix or one made elsewhere: no script or recording needed. Choose the partner and a name, then upload the file on the next page.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="label">Partner</span>
            <select name="partnerId" className="input" defaultValue={partner ?? ""}>
              <option value="">New partner (type the name →)</option>
              {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">New partner name</span>
            <input name="newPartner" className="input" placeholder="Only if not in the list" />
          </label>
          <label className="block">
            <span className="label">Ad name</span>
            <input name="title" className="input" placeholder="e.g. Holiday offer 2025" />
          </label>
        </div>
        <SubmitButton pending="Opening…">Next: upload the audio file</SubmitButton>
      </form>
    </div>
  );
}
