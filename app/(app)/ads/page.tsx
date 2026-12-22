import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { aiConfigured } from "@/lib/ai/scriptWriter";
import { ttsConfigured } from "@/lib/ai/voices";
import { Notice, SCRIPT_STATUS, STYLE_LABEL } from "./status";
import { deleteBrief, rewriteFromSaved } from "./actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { SubmitButton } from "@/components/ads/SubmitButton";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ err?: string; msg?: string }> }) {
  await requireStaff();
  const { err, msg } = await searchParams;
  const [briefs, voiceCount, musicCount] = await Promise.all([
    db.adBrief.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, style: true, fromPartner: true, partner: { select: { name: true } }, _count: { select: { files: true } }, scripts: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, style: true, audio: { select: { id: true } } } } },
    }),
    db.voice.count({ where: { active: true } }),
    db.musicTrack.count(),
  ]);
  const testMode = process.env.AI_MOCK === "1";
  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Ad studio"
        am="የማስታወቂያ ስቱዲዮ"
        action={<div className="flex flex-wrap gap-2"><Link className="btn-ghost" href="/ads/new#audio">Upload a finished audio ad</Link><Link className="btn" href="/ads/new">Upload partner information</Link></div>}
      />
      <Notice err={err} msg={msg} />
      {testMode && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          Test mode is on: scripts are samples and voices are a hum, so you can try every step without paying for Claude or ElevenLabs.
        </p>
      )}
      {!testMode && (!aiConfigured() || !ttsConfigured()) && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {!aiConfigured() && "Script writing needs a free GEMINI_API_KEY (from aistudio.google.com). "}
          {!ttsConfigured() && "Voices: record them in the app for free, or add a free Azure Speech key for computer voices. "}
          Add them in your hosting settings (Vercel → Settings → Environment Variables), never in chat.
        </p>
      )}
      <section className="card">
        <h2 className="mb-3 font-semibold">Ads <span className="text-sm font-normal text-slate-500">({briefs.length})</span></h2>
        {briefs.length === 0 ? (
          <Empty>No briefs yet. Press “Upload partner information”: the app reads it and writes a 1-minute production script, then one button produces the audio ad.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100">
            {briefs.map((b) => {
              const approved = b.scripts.find((s) => s.status === "APPROVED");
              const sent = b.scripts.find((s) => s.status === "SENT");
              const changes = b.scripts.find((s) => s.status === "CHANGES");
              const st = approved ? "APPROVED" : changes ? "CHANGES" : sent ? "SENT" : null;
              const href = b.scripts[0] ? `/ads/scripts/${b.scripts[0].id}` : `/ads/${b.id}`;
              const uploaded = b.scripts[0]?.style === "UPLOADED";
              const docs = b._count.files;
              return (
                <li key={b.id} className="py-3 first:pt-0 last:pb-0" data-testid="brief-row">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <Link className="font-medium hover:underline" href={href}>{b.title}</Link>
                      <p className="text-sm text-slate-500">
                        {b.partner.name} · {uploaded ? "Finished audio, uploaded" : STYLE_LABEL[b.style] ?? b.style}
                        {docs > 0 && ` · ${docs} saved doc${docs > 1 ? "s" : ""}`}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {st ? (
                          <Badge tone={SCRIPT_STATUS[st].tone}>{SCRIPT_STATUS[st].label}</Badge>
                        ) : b.scripts.length ? (
                          <Badge>Script written</Badge>
                        ) : b.fromPartner ? (
                          <Badge tone="amber">New from partner: write the script</Badge>
                        ) : (
                          <Badge>Needs scripts</Badge>
                        )}
                        <Badge tone={b.scripts.some((x) => x.audio) ? "green" : "slate"}>{b.scripts.some((x) => x.audio) ? "🎧 Audio ready" : "No audio yet"}</Badge>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Link className="btn !px-3 !py-1.5 text-sm" href={href}>Open</Link>
                      {!uploaded && (
                        <form action={rewriteFromSaved}>
                          <input type="hidden" name="id" value={b.id} />
                          {b.scripts[0] && <input type="hidden" name="fromScript" value={b.scripts[0].id} />}
                          <SubmitButton className="btn-ghost !px-3 !py-1.5 whitespace-nowrap text-sm" pending="Rewriting…" disabled={!aiConfigured()}>
                            ↻ Rewrite
                          </SubmitButton>
                        </form>
                      )}
                      <form action={deleteBrief}>
                        <input type="hidden" name="id" value={b.id} />
                        <ConfirmButton className="btn-ghost !px-3 !py-1.5 text-sm !text-red-700" message={`Delete the ad “${b.title}” for ${b.partner.name}? Every version, recording and MP3 is deleted for good.`}>
                          🗑 Delete
                        </ConfirmButton>
                      </form>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/ads/voices" className="card hover:ring-2 hover:ring-brand/30">
          <p className="font-semibold">Voices <span className="text-sm font-normal text-brand-dark">ድምጾች</span></p>
          <p className="text-sm text-slate-500">{voiceCount} active. Add your voice actors’ cloned voices and stock voices.</p>
        </Link>
        <Link href="/ads/music" className="card hover:ring-2 hover:ring-brand/30">
          <p className="font-semibold">Music <span className="text-sm font-normal text-brand-dark">ሙዚቃ</span></p>
          <p className="text-sm text-slate-500">{musicCount} tracks. Upload licensed background music by mood.</p>
        </Link>
      </div>
    </div>
  );
}
