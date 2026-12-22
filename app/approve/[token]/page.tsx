import Image from "next/image";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { COMPANY } from "@/lib/company";
import { partnerMayHear } from "@/lib/sharedAd";
import { approve, requestChanges } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Approve your radio ad", robots: { index: false } };

type Line = { speaker: string; text: string; cue: string };

export default async function ApprovePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ err?: string }>;
}) {
  const { token } = await params;
  const { err } = await searchParams;
  const s = await db.adScript.findUnique({
    where: { approvalToken: token },
    include: { brief: { include: { partner: true } }, audio: { select: { durationMs: true } } },
  });
  if (!s || s.status === "DRAFT") notFound();
  const lines = s.lines as Line[];
  const hear = s.audio && (await partnerMayHear(s.id));

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 md:p-8">
      <header className="flex items-center gap-3">
        <Image src="/logo.png" alt="" width={56} height={43} />
        <div>
          <p className="font-bold">{COMPANY.name}</p>
          <p className="text-xs text-slate-500">{COMPANY.program} · {COMPANY.station}</p>
        </div>
      </header>
      <section className="card space-y-4">
        <div>
          <p className="text-sm text-slate-500">Radio ad for {s.brief.partner.name}</p>
          <h1 className="text-xl font-bold">{s.brief.title}</h1>
          <p className="text-sm text-brand-dark">ማስታወቂያዎን ያዳምጡና ያጽድቁ · Listen and approve your ad</p>
        </div>
        {hear && s.audio && (
          <div>
            <audio controls src={`/api/approve/${token}/audio`} className="w-full" />
            <p className="mt-1 text-xs text-slate-500">Length {(s.audio.durationMs / 1000).toFixed(0)} seconds</p>
          </div>
        )}
        <ol className="space-y-2 text-sm" lang="am">
          {lines.map((l, i) => (
            <li key={i}><b className="text-brand-dark">{l.speaker === "NARRATOR" ? "ተራኪ" : l.speaker}:</b> {l.text}</li>
          ))}
        </ol>
      </section>

      {s.status === "APPROVED" && (
        <p className="rounded-lg bg-emerald-50 p-4 text-emerald-800">ጸድቋል። አመሰግናለን! Approved. Thank you, we will schedule it on air.</p>
      )}
      {s.status === "CHANGES" && (
        <p className="rounded-lg bg-amber-50 p-4 text-amber-800">
          ለውጡን ተቀብለናል። We received your change request and will send a new version: “{s.feedback}”
        </p>
      )}
      {s.status === "SENT" && (
        <section className="card space-y-4">
          <form action={approve}>
            <input type="hidden" name="token" value={token} />
            <button className="btn w-full py-3 text-base">አጽድቅ · Approve this ad</button>
          </form>
          <form action={requestChanges} className="space-y-2 border-t border-slate-200 pt-4">
            <input type="hidden" name="token" value={token} />
            <label className="block">
              <span className="label">ለውጥ ይፈልጋሉ? What should we change?</span>
              <textarea name="feedback" rows={3} className="input" required />
            </label>
            {err && <p className="text-sm text-red-700">Please write what to change.</p>}
            <button className="btn-ghost">Ask for changes</button>
          </form>
        </section>
      )}
      <footer className="text-center text-xs text-slate-400">
        {COMPANY.name} · {COMPANY.phones.join(" · ")}
      </footer>
    </main>
  );
}
