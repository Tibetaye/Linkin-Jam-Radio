import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { aiConfigured } from "@/lib/ai/scriptWriter";
import { ttsConfigured } from "@/lib/ai/voices";
import { Notice, SCRIPT_STATUS, STYLE_LABEL } from "./status";
import { deleteBrief, rewriteFromSaved } from "./actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { SubmitButton } from "@/components/ads/SubmitButton";

export const dynamic = "force-dynamic";

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ err?: string; msg?: string }> }) {
  const { err, msg } = await searchParams;
  const [briefs, voiceCount, musicCount] = await Promise.all([
    db.adBrief.findMany({
      orderBy: { createdAt: "desc" },
      include: { partner: true, _count: { select: { files: true } }, scripts: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, audio: { select: { id: true } } } } },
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
      <section className="card">
        <h2 className="mb-3 font-semibold">Ad briefs</h2>
        {briefs.length === 0 ? (
          <Empty>No briefs yet. Press “Upload partner information”: the app reads it and writes a 1-minute production script, then one button produces the audio ad.</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Ad</th><th>Partner</th><th>Style</th><th>Audio</th><th>Progress</th><th></th></tr>
            </thead>
            <tbody>
              {briefs.map((b) => {
                const approved = b.scripts.find((s) => s.status === "APPROVED");
                const sent = b.scripts.find((s) => s.status === "SENT");
                const changes = b.scripts.find((s) => s.status === "CHANGES");
                const st = approved ? "APPROVED" : changes ? "CHANGES" : sent ? "SENT" : null;
                return (
                  <tr key={b.id}>
                    <td><Link className="font-medium hover:underline" href={b.scripts[0] ? `/ads/scripts/${b.scripts[0].id}` : `/ads/${b.id}`}>{b.title}</Link></td>
                    <td>{b.partner.name}</td>
                    <td>{STYLE_LABEL[b.style] ?? b.style}</td>
                    <td>{b.scripts.some((x) => x.audio) ? "Ready" : "Not produced"}</td>
                    <td>
                      {st ? (
                        <Badge tone={SCRIPT_STATUS[st].tone}>{SCRIPT_STATUS[st].label}</Badge>
                      ) : b.scripts.length ? (
                        <Badge>Script written</Badge>
                      ) : b.fromPartner ? (
                        <Badge tone="amber">New from partner: write the script</Badge>
                      ) : (
                        <Badge>Needs scripts</Badge>
                      )}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                      <form action={rewriteFromSaved}>
                        <input type="hidden" name="id" value={b.id} />
                        {b.scripts[0] && <input type="hidden" name="fromScript" value={b.scripts[0].id} />}
                        <SubmitButton className="btn-ghost whitespace-nowrap text-xs" pending="Rewriting…" disabled={!aiConfigured()}>
                          ↻ Rewrite{b._count.files ? ` from ${b._count.files} saved doc${b._count.files > 1 ? "s" : ""}` : ""}
                        </SubmitButton>
                      </form>
                      <form action={deleteBrief}>
                        <input type="hidden" name="id" value={b.id} />
                        <ConfirmButton className="rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50" message={`Delete the ad “${b.title}” for ${b.partner.name}? Every version, recording and MP3 is deleted for good.`}>
                          🗑 Delete
                        </ConfirmButton>
                      </form>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
