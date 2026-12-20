import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Badge, PageHeader } from "@/components/ui";
import { lineHash, ttsConfigured } from "@/lib/ai/voices";
import { appUrl } from "@/lib/appUrl";
import { Mixer } from "@/components/ads/Mixer";
import { SubmitButton } from "@/components/ads/SubmitButton";
import { generateVoices, markApproved, saveScript, sendForApproval } from "../../actions";
import { Notice, SCRIPT_STATUS, STYLE_LABEL } from "../../status";

export const dynamic = "force-dynamic";
// Making the voice lines calls ElevenLabs once per line.
export const maxDuration = 300;

type Line = { speaker: string; text: string; cue: string };
type Character = { name: string; description: string; gender: string };

export default async function ScriptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; msg?: string }>;
}) {
  const { id } = await params;
  const { err, msg } = await searchParams;
  const s = await db.adScript.findUnique({
    where: { id },
    include: {
      brief: { include: { partner: true } },
      lineAudio: { select: { lineIndex: true, textHash: true } },
      audio: { select: { durationMs: true, createdAt: true } },
    },
  });
  if (!s) notFound();
  const [voices, music] = await Promise.all([
    db.voice.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    db.musicTrack.findMany({ select: { id: true, name: true, mood: true }, orderBy: { name: "asc" } }),
  ]);
  const lines = s.lines as Line[];
  const characters = s.characters as Character[];
  const voiceMap = (s.voiceMap ?? {}) as Record<string, string>;
  const speakers = [...new Set(["NARRATOR", ...characters.map((c) => c.name), ...lines.map((l) => l.speaker)])];
  const usedSpeakers = [...new Set(lines.map((l) => l.speaker))];
  const st = SCRIPT_STATUS[s.status] ?? SCRIPT_STATUS.DRAFT;

  const lineReady = lines.map((l, i) => {
    const v = voices.find((x) => x.id === voiceMap[l.speaker]);
    const a = s.lineAudio.find((x) => x.lineIndex === i);
    return Boolean(v && a && a.textHash === lineHash(l.text, v.elevenVoiceId));
  });
  const allVoiced = lines.length > 0 && lineReady.every(Boolean);
  const musicChoice = s.musicId ?? "";
  const sortedMusic = [...music].sort((a, b) => Number(b.mood === s.musicMood) - Number(a.mood === s.musicMood));
  const approvalLink = `${await appUrl()}/approve/${s.approvalToken}`;
  const v = Date.now(); // cache-buster so a remade line plays its new audio

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={s.title}
        am={`${s.brief.partner.name} · ${s.brief.title} · option ${s.option}`}
        action={<Link className="btn-ghost" href={`/ads/${s.briefId}`}>← All options</Link>}
      />
      <div className="flex flex-wrap gap-2">
        <Badge tone="brand">{STYLE_LABEL[s.style] ?? s.style}</Badge>
        <Badge tone={st.tone}>{st.label}</Badge>
        {s.musicMood && <Badge>Music mood: {s.musicMood}</Badge>}
      </div>
      <Notice err={err} msg={msg} />
      {s.status === "CHANGES" && s.feedback && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700"><b>The partner asked for changes:</b> {s.feedback}</p>
      )}
      {s.summaryEn && <p className="text-sm text-slate-600">{s.summaryEn}</p>}

      <form action={saveScript} className="card space-y-4">
        <input type="hidden" name="id" value={s.id} />
        <input type="hidden" name="count" value={lines.length} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">1. Script</h2>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">Title</span>
            <input name="title" defaultValue={s.title} className="input w-64" />
          </label>
        </div>
        {characters.length > 0 && (
          <ul className="text-xs text-slate-500">
            {characters.map((c) => <li key={c.name}><b className="text-ink">{c.name}</b> ({c.gender}): {c.description}</li>)}
          </ul>
        )}
        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[9rem_1fr]">
              <div className="space-y-2">
                <select name={`speaker_${i}`} defaultValue={l.speaker} className="input">
                  {speakers.map((sp) => <option key={sp}>{sp}</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs text-slate-500">
                  <input type="checkbox" name={`del_${i}`} /> Remove line
                </label>
              </div>
              <div className="space-y-2">
                <textarea name={`text_${i}`} defaultValue={l.text} rows={2} className="input" lang="am" />
                <input name={`cue_${i}`} defaultValue={l.cue} placeholder="Producer cue (not spoken)" className="input text-xs" />
              </div>
            </div>
          ))}
          <div className="grid gap-2 rounded-lg border border-dashed border-slate-300 p-3 sm:grid-cols-[9rem_1fr]">
            <select name="speaker_new" className="input" defaultValue="NARRATOR">
              {speakers.map((sp) => <option key={sp}>{sp}</option>)}
            </select>
            <div className="space-y-2">
              <textarea name="text_new" rows={2} className="input" placeholder="Add a line (optional)" lang="am" />
              <input name="cue_new" placeholder="Producer cue" className="input text-xs" />
            </div>
          </div>
        </div>

        <h2 className="pt-2 font-semibold">2. Voices and music</h2>
        {voices.length === 0 ? (
          <p className="text-sm text-amber-800">No voices yet. <Link className="underline" href="/ads/voices">Add voices</Link> first.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {usedSpeakers.map((sp) => {
              const ch = characters.find((c) => c.name === sp);
              return (
                <label key={sp} className="block">
                  <span className="label">{sp}{ch ? ` (${ch.gender})` : ""}</span>
                  <select name={`voice_${sp}`} defaultValue={voiceMap[sp] ?? ""} className="input">
                    <option value="">Choose a voice…</option>
                    {voices.map((vo) => (
                      <option key={vo.id} value={vo.id}>
                        {vo.name} · {vo.gender}{vo.kind === "CLONED" ? " · our actor" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        )}
        <label className="block max-w-md">
          <span className="label">Background music</span>
          <select name="musicId" defaultValue={musicChoice} className="input">
            <option value="">No music</option>
            {sortedMusic.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.mood})</option>)}
          </select>
          {music.length === 0 && <span className="text-xs text-slate-500"><Link className="underline" href="/ads/music">Upload music</Link> to use it here.</span>}
        </label>
        <button className="btn">Save script, voices and music</button>
      </form>

      <section className="card space-y-4">
        <h2 className="font-semibold">3. Record the voices</h2>
        <ol className="space-y-2">
          {lines.map((l, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="w-6 text-slate-400">{i + 1}</span>
              <span className="min-w-0 flex-1"><b className="text-brand-dark">{l.speaker}:</b> {l.text}</span>
              {lineReady[i] ? (
                <audio controls preload="none" src={`/api/ads/line/${s.id}/${i}?v=${v}`} className="h-8 w-56" />
              ) : (
                <Badge tone="amber">No voice yet</Badge>
              )}
            </li>
          ))}
        </ol>
        <form action={generateVoices}>
          <input type="hidden" name="id" value={s.id} />
          <SubmitButton pending="Making voices…" disabled={!ttsConfigured() || allVoiced}>
            {allVoiced ? "All lines have voices" : "Make the voice lines"}
          </SubmitButton>
          {!ttsConfigured() && <span className="ml-3 text-sm text-amber-800">Needs ELEVENLABS_API_KEY in the hosting settings.</span>}
        </form>
        <p className="text-xs text-slate-500">Only new or changed lines are remade, so edits don’t cost the whole script again. Save the script first if you changed it.</p>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">4. Mix the spot (60 seconds or less)</h2>
        {s.audio && (
          <div className="space-y-1">
            <p className="text-sm">Saved mix: <b>{(s.audio.durationMs / 1000).toFixed(1)} s</b></p>
            <audio controls src={`/api/ads/audio/${s.id}?v=${s.audio.createdAt.getTime()}`} className="w-full" data-testid="saved-mix" />
            <a className="text-sm text-brand-dark underline" href={`/api/ads/audio/${s.id}`} download={`${s.brief.partner.name} - ${s.title}.mp3`}>Download MP3</a>
          </div>
        )}
        {allVoiced ? (
          <Mixer
            lineUrls={lines.map((_, i) => `/api/ads/line/${s.id}/${i}?v=${v}`)}
            musicUrl={s.musicId ? `/api/ads/music/${s.musicId}` : null}
            saveUrl={`/api/ads/audio/${s.id}`}
          />
        ) : (
          <p className="text-sm text-slate-500">Make the voice lines first.</p>
        )}
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">5. Partner approval</h2>
        <p className="text-sm text-slate-600">
          The partner gets a link by their usual channels (WhatsApp, SMS or email) where they can read the script, listen, and approve or ask for changes.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <form action={sendForApproval}>
            <input type="hidden" name="id" value={s.id} />
            <button className="btn" disabled={s.status === "APPROVED"}>
              {s.status === "SENT" ? "Send the link again" : "Send for approval"}
            </button>
          </form>
          {s.status !== "APPROVED" && (
            <form action={markApproved}>
              <input type="hidden" name="id" value={s.id} />
              <button className="btn-ghost">Partner approved by phone</button>
            </form>
          )}
        </div>
        {s.status !== "DRAFT" && <p className="break-all text-xs text-slate-500">Approval link: {approvalLink}</p>}
        {s.status === "APPROVED" && (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
            Approved. Book its airtime on the <Link className="underline" href="/calendar">ad calendar</Link> or from the partner’s{" "}
            <Link className="underline" href={`/partners/${s.brief.partnerId}#contracts`}>contracts</Link>.
          </p>
        )}
      </section>
    </div>
  );
}
