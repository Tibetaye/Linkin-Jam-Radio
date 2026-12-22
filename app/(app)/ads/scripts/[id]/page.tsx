import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Badge, PageHeader } from "@/components/ui";
import { azureConfigured, elevenConfigured, recordedHash, ttsConfigured } from "@/lib/ai/voices";
import type { CompanyFactsT } from "@/lib/ai/scriptWriter";
import { SPEECH_MAX_SECONDS, SPEECH_MIN_SECONDS, speechSeconds, spokenWords } from "@/lib/adLength";
import { appUrl } from "@/lib/appUrl";
import { Studio } from "@/components/ads/studio/Studio";
import { UploadMix } from "@/components/ads/UploadMix";
import { FileBroadcastMaster } from "@/components/ads/BroadcastMaster";
import { WaveEditorPanel } from "@/components/ads/WaveEditor";
import { readMixSettings } from "@/lib/mixSettings";
import { directorConfigured, type SavedNotes } from "@/lib/ai/director";
import { PrintButton } from "@/components/print/PrintButton";
import { deleteAdAudio, deleteScript, markApproved, rewriteFromSaved, saveScript, sendForApproval } from "../../actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { SubmitButton } from "@/components/ads/SubmitButton";
import { aiConfigured } from "@/lib/ai/scriptWriter";
import { Notice, SCRIPT_STATUS, STYLE_LABEL } from "../../status";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";
// Making the voice lines calls the voice service once per line.
export const maxDuration = 300;

type Line = { speaker: string; text: string; cue: string; sfx?: string };
type Character = { name: string; description: string; gender: string };

export default async function ScriptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; msg?: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const { err, msg } = await searchParams;
  const s = await db.adScript.findUnique({
    where: { id },
    include: {
      brief: { include: { partner: true, files: { select: { name: true } } } },
      lineAudio: { select: { lineIndex: true, textHash: true } },
      audio: { select: { durationMs: true, createdAt: true, releasedAt: true, editedAt: true } },
    },
  });
  if (!s) notFound();
  const [voices, music] = await Promise.all([
    db.voice.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    db.musicTrack.findMany({ select: { id: true, name: true, mood: true }, orderBy: { name: "asc" } }),
  ]);
  const lines = s.lines as Line[];
  const facts = s.brief.extracted as CompanyFactsT | null;
  const characters = s.characters as Character[];
  const voiceMap = (s.voiceMap ?? {}) as Record<string, string>;
  const speakers = [...new Set(["NARRATOR", ...characters.map((c) => c.name), ...lines.map((l) => l.speaker)])];
  const usedSpeakers = [...new Set(lines.map((l) => l.speaker))];
  const st = SCRIPT_STATUS[s.status] ?? SCRIPT_STATUS.DRAFT;

  const musicChoice = s.musicId ?? "";
  const sortedMusic = [...music].sort((a, b) => Number(b.mood === s.musicMood) - Number(a.mood === s.musicMood));
  const approvalLink = `${await appUrl()}/approve/${s.approvalToken}`;
  const newMix = Boolean(s.audio && !s.audio.releasedAt); // exported or uploaded since it was last sent

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={s.title}
        am={`${s.brief.partner.name} · ${s.brief.title} · option ${s.option}`}
        action={<div className="no-print flex flex-wrap gap-2"><Link className="btn-ghost" href="/ads">← Ad studio</Link><PrintButton /></div>}
      />
      <div className="flex flex-wrap gap-2">
        <Badge tone="brand">{STYLE_LABEL[s.style] ?? s.style}</Badge>
        <Badge tone={st.tone}>{st.label}</Badge>
        {s.musicMood && <Badge>Music mood: {s.musicMood}</Badge>}
      </div>
      <Notice err={err} msg={msg} />
      {lines.length > 0 && (
      <form action={rewriteFromSaved} className="no-print flex flex-wrap items-center gap-2" data-testid="rewrite">
        <input type="hidden" name="id" value={s.briefId} />
        <input type="hidden" name="fromScript" value={s.id} />
        <input type="hidden" name="style" value={s.brief.style} />
        <SubmitButton pending="Rewriting… (up to 2 minutes)" disabled={!aiConfigured()}>↻ Rewrite from saved documents</SubmitButton>
        <input
          name="direction"
          className="input min-w-0 flex-1 basis-56 py-1.5 text-sm"
          placeholder="Optional direction, e.g. funnier"
          title={`Uses the material already uploaded${s.brief.files.length ? `: ${s.brief.files.map((f) => f.name).join(", ")}` : ""}. Keeps the voices, music and mixer settings.`}
        />
      </form>
      )}
      {s.status === "CHANGES" && s.feedback && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700"><b>The partner asked for changes:</b> {s.feedback}</p>
      )}
      {s.summaryEn && <p className="text-sm text-slate-600">{s.summaryEn}</p>}

      {facts && (
        <section className="card space-y-2 text-sm">
          <h2 className="font-semibold">Key facts taken from the partner&apos;s information</h2>
          <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr]">
            {([
              ["Business", facts.business_name],
              ["What they do", facts.what_they_do],
              ["Products and services", facts.products_services.join(", ")],
              ["Offer", facts.offer],
              ["Why choose them", facts.selling_points.join("; ")],
              ["Contact", facts.contact],
              ["Slogan", facts.slogan],
            ] as [string, string][]).filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          {facts.missing.length > 0 && <p className="text-amber-800">Not in the material: {facts.missing.join("; ")}. Add it under “Edit” or upload more, if it should be in the ad.</p>}
        </section>
      )}

      {lines.length > 0 && (
        <>
      <section className="card space-y-4">
        <h2 className="font-semibold">Production script · 1 minute</h2>
        {characters.length > 0 && (
          <ul className="text-sm text-slate-600">
            {characters.map((c) => <li key={c.name}><b className="text-ink">{c.name}</b> ({c.gender}): {c.description}</li>)}
            <li><b className="text-ink">NARRATOR</b>: announcer for the closing tag</li>
          </ul>
        )}
        <p className="text-sm"><b>Music:</b> {s.musicMood ?? "warm"} music: about 2 s intro, then it ducks automatically under the voices and comes back up for the ending. The whole spot fills the minute but never goes over 60 seconds.</p>
        <table className="table">
          <thead><tr><th>#</th><th>Voice</th><th>Line (Amharic)</th><th>Sound and notes</th></tr></thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="text-slate-400">{i + 1}</td>
                <td className="whitespace-nowrap font-medium text-brand-dark">{l.speaker}</td>
                <td lang="am">{l.text}</td>
                <td className="text-xs text-slate-600">{[l.sfx ? `SFX: ${l.sfx}` : "", l.cue].filter(Boolean).join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(() => {
          const words = spokenWords(lines);
          const secs = Math.round(speechSeconds(lines));
          const tone = secs > SPEECH_MAX_SECONDS ? "bg-amber-50 text-amber-800" : secs < SPEECH_MIN_SECONDS ? "bg-sky-50 text-sky-800" : "bg-emerald-50 text-emerald-800";
          const note =
            secs > SPEECH_MAX_SECONDS
              ? `too long: cut about ${Math.ceil((secs - 52) * 2.2)} words under “Edit” so it fits in 1 minute with music.`
              : secs < SPEECH_MIN_SECONDS
                ? `short: the music will fill the rest of the minute, or add about ${Math.ceil((52 - secs) * 2.2)} words under “Edit”.`
                : "fills the minute with a music intro and ending.";
          return <p className={`rounded-lg p-2 text-sm ${tone}`}>About {secs} seconds of speech ({words} words): {note}</p>;
        })()}
      </section>

      <section id="studio" className="no-print scroll-mt-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Radio studio · the audio ad</h2>
          <p className="text-xs text-slate-500">
            {ttsConfigured()
              ? <>Lines you don&apos;t record are read by your <Link className="underline" href="/ads/voices">voice library</Link>{azureConfigured() && !elevenConfigured() ? " (free Azure voices)" : ""}.</>
              : "Record every line in the voice booth (no voice service is set up)."}{" "}
            <Link className="underline" href="/ads/music">Upload music</Link>
          </p>
        </div>
        <Studio
          scriptId={s.id}
          lines={lines.map((l) => ({ speaker: l.speaker, text: l.text, cue: l.cue, sfx: l.sfx }))}
          initialSettings={readMixSettings(s.mixSettings, usedSpeakers)}
          initialHas={lines.map((l, i) => {
            const a = s.lineAudio.find((x) => x.lineIndex === i);
            return Boolean(a) && (a!.textHash === recordedHash(l.text) || !a!.textHash.startsWith("rec:"));
          })}
          musicChoice={readMixSettings(s.mixSettings, []).music.builtIn ? "builtin" : (s.musicId ?? "auto")}
          tracks={sortedMusic}
          tts={ttsConfigured()}
          eleven={elevenConfigured()}
          exported={s.audio ? { seconds: s.audio.durationMs / 1000, at: s.audio.createdAt.getTime(), edited: Boolean(s.audio.editedAt) } : null}
          downloadName={`${s.brief.partner.name} - ${s.title}`}
          initialNotes={(s.directorNotes ?? null) as SavedNotes | null}
          directorOn={directorConfigured()}
        />
      </section>

      <details className="no-print card">
        <summary className="cursor-pointer font-semibold">Edit the script, voices or music</summary>
      <form action={saveScript} className="card space-y-4">
        <input type="hidden" name="id" value={s.id} />
        <input type="hidden" name="count" value={lines.length} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Script</h2>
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
                <div className="grid gap-2 sm:grid-cols-2">
                  <input name={`sfx_${i}`} defaultValue={l.sfx ?? ""} placeholder="Sound effect as the line starts (optional)" className="input text-xs" />
                  <input name={`cue_${i}`} defaultValue={l.cue} placeholder="Producer note (not spoken)" className="input text-xs" />
                </div>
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

        <h2 className="pt-2 font-semibold">Voices and music</h2>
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
            <option value="">{elevenConfigured() ? "Made to fit by ElevenLabs" : "Pick one of my tracks by mood"}</option>
            {sortedMusic.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.mood})</option>)}
          </select>
          {music.length === 0 && <span className="text-xs text-slate-500"><Link className="underline" href="/ads/music">Upload music</Link> to use it here.</span>}
        </label>
        <button className="btn">Save script, voices and music</button>
      </form>
      </details>

        </>
      )}

      <section id="upload" className="no-print card scroll-mt-4 space-y-2">
        <h2 className="font-semibold">{lines.length ? "Or upload a finished audio ad" : "The finished audio ad"}</h2>
        <p className="text-sm text-slate-600">
          Already have a 1-minute mix made elsewhere, or an earlier one? Upload it here (MP3, M4A, WAV, at most 60 seconds). It becomes this ad&apos;s final mix{lines.length ? " in place of the studio export" : ""}.
        </p>
        <UploadMix scriptId={s.id} hasMix={Boolean(s.audio)} />
        {lines.length === 0 && s.audio && (
          <div className="flex flex-wrap items-center gap-2">
            <audio className="min-w-0 flex-1" controls preload="none" src={`/api/ads/audio/${s.id}?v=${s.audio.createdAt.getTime()}`} />
            <FileBroadcastMaster scriptId={s.id} name={`${s.brief.partner.name} - ${s.title}`} version={s.audio.createdAt.getTime()} />
          </div>
        )}
        {lines.length === 0 && s.audio && (
          <WaveEditorPanel scriptId={s.id} version={s.audio.createdAt.getTime()} />
        )}
      </section>

      <section className="no-print card space-y-3">
        <h2 className="font-semibold">Partner approval</h2>
        <p className="text-sm text-slate-600">
          The partner gets a link by their usual channels (WhatsApp, SMS or email) where they can read the script, listen, and approve or ask for changes.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <form action={sendForApproval}>
            <input type="hidden" name="id" value={s.id} />
            <button className="btn" disabled={s.status === "APPROVED" && !newMix}>
              {newMix && s.status !== "DRAFT" ? "Send the new mix to the partner" : s.status === "SENT" ? "Send the link again" : "Send for approval"}
            </button>
          </form>
          {s.status !== "APPROVED" && (
            <form action={markApproved}>
              <input type="hidden" name="id" value={s.id} />
              <button className="btn-ghost">Partner approved by phone</button>
            </form>
          )}
        </div>
        <p className="text-sm text-slate-600">
          {!s.audio
            ? "The partner hears nothing yet: export the mix in the studio first."
            : s.audio.releasedAt
              ? `The partner can play only this final mix, sent ${s.audio.releasedAt.toISOString().slice(0, 10)}. Drafts, takes and voice lines stay private.`
              : "This mix is private. The partner hears it only after you send it."}
        </p>
        {s.status !== "DRAFT" && <p className="break-all text-xs text-slate-500">Approval link: {approvalLink}</p>}
        {s.status === "APPROVED" && (
          <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
            Approved. Book its airtime on the <Link className="underline" href="/calendar">ad calendar</Link> or from the partner’s{" "}
            <Link className="underline" href={`/partners/${s.brief.partnerId}#contracts`}>contracts</Link>.
          </p>
        )}
      </section>
      <section className="no-print card space-y-3">
        <h2 className="font-semibold">Delete</h2>
        <div className="flex flex-wrap gap-3">
          {s.audio && (
            <form action={deleteAdAudio}>
              <input type="hidden" name="id" value={s.id} />
              <ConfirmButton className="btn-ghost" message="Delete the exported MP3 of this ad? The recordings and mixer settings are kept, so you can export it again.">
                Delete the exported MP3 only
              </ConfirmButton>
            </form>
          )}
          <form action={deleteScript}>
            <input type="hidden" name="id" value={s.id} />
            <ConfirmButton message={`Delete the production “${s.title}”? Its script, all recorded takes, mixer settings and the MP3 are deleted for good.`}>
              Delete this production
            </ConfirmButton>
          </form>
        </div>
        <p className="text-xs text-slate-500">To delete the whole ad with every version and the partner material, open the ad’s brief or use the Ad studio list.</p>
      </section>
    </div>
  );
}
