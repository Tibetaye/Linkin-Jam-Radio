import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { aiConfigured } from "@/lib/ai/scriptWriter";
import { ttsConfigured } from "@/lib/ai/voices";
import { SCRIPT_STATUS, STYLE_LABEL } from "./status";

export const dynamic = "force-dynamic";

export default async function AdsPage() {
  const [briefs, voiceCount, musicCount] = await Promise.all([
    db.adBrief.findMany({
      orderBy: { createdAt: "desc" },
      include: { partner: true, scripts: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, audio: { select: { id: true } } } } },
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
        action={<Link className="btn" href="/ads/new">Upload partner information</Link>}
      />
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
              <tr><th>Ad</th><th>Partner</th><th>Style</th><th>Audio</th><th>Progress</th></tr>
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
