import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePartnerReady } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/ads/SubmitButton";

const MAX_UPLOAD = 4 * 1024 * 1024;
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
const OK = new Set(Object.values(TYPES));
const mimeOf = (f: File) => (f.type && OK.has(f.type) ? f.type : TYPES[f.name.toLowerCase().split(".").pop() ?? ""] ?? "");

// The partner sends material for a new ad. Staff see it in the ad studio and write the script from there.
async function sendInfo(fd: FormData) {
  "use server";
  const user = await requirePartnerReady();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.reduce((s, f) => s + f.size, 0) > MAX_UPLOAD) redirect("/portal/new-ad?err=size");
  if (files.some((f) => !mimeOf(f))) redirect("/portal/new-ad?err=type");
  const message = String(fd.get("message") ?? "").trim().slice(0, 4000);
  if (!message && files.length === 0) redirect("/portal/new-ad?err=empty");
  const title = String(fd.get("title") ?? "").trim().slice(0, 120) || "New radio ad";
  await db.adBrief.create({
    data: {
      partnerId: user.partnerId,
      title,
      message: message || "See the attached material.",
      contactLine: String(fd.get("contactLine") ?? "").trim().slice(0, 300) || null,
      notes: `Sent by ${user.name} (${user.username}) from the partner page.`,
      fromPartner: true,
      files: {
        create: await Promise.all(files.map(async (f) => ({ name: f.name.slice(0, 200), mime: mimeOf(f), data: new Uint8Array(await f.arrayBuffer()) }))),
      },
    },
  });
  redirect("/portal?sent=1");
}

const ERRORS: Record<string, string> = {
  size: "Files must be 4 MB or less in total.",
  type: "Please upload PDF, Word (.docx), text files or photos.",
  empty: "Describe your offer or upload your company information.",
};

export default async function NewAdInfo({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  await requirePartnerReady();
  const { err } = await searchParams;
  return (
    <div className="max-w-2xl">
      <PageHeader title="Send information for a new ad" am="ለአዲስ ማስታወቂያ መረጃ ይላኩ" />
      <p className="mb-4 text-sm text-slate-600">
        Upload your brochure, price list, photos or a short description. Our team writes the 1-minute script,
        records it, and sends it back here for you to approve.
      </p>
      <form action={sendInfo} className="card space-y-4">
        <div>
          <label className="label" htmlFor="title">What is this ad for? / ማስታወቂያው ስለምንድን ነው?</label>
          <input className="input" id="title" name="title" placeholder="e.g. Holiday discount on school uniforms" />
        </div>
        <div>
          <label className="label" htmlFor="message">Your message or offer / መልዕክትዎ</label>
          <textarea className="input min-h-28" id="message" name="message" placeholder="What should listeners remember? Prices and offers exactly as you want them said." />
        </div>
        <div>
          <label className="label" htmlFor="contactLine">Phone, address or landmark to say on air</label>
          <input className="input" id="contactLine" name="contactLine" />
        </div>
        <div>
          <label className="label" htmlFor="files">Files (PDF, Word, text or photos, up to 4 MB)</label>
          <input className="input" id="files" name="files" type="file" multiple accept=".pdf,.docx,.txt,image/*" />
        </div>
        {err && ERRORS[err] && <p className="text-sm text-red-700">{ERRORS[err]}</p>}
        <SubmitButton pending="Sending…">Send to the Linkin’ Jam team / ላክ</SubmitButton>
      </form>
    </div>
  );
}
