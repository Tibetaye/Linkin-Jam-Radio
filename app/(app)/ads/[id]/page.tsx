import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { aiConfigured } from "@/lib/ai/scriptWriter";
import { deleteBrief, deleteScript, rewriteFromSaved } from "../actions";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Notice, SCRIPT_STATUS, STYLE_LABEL } from "../status";
import { SubmitButton } from "@/components/ads/SubmitButton";
import { requireStaff } from "@/lib/auth";

export const dynamic = "force-dynamic";
// Writing three scripts with Claude can take a minute or two.
export const maxDuration = 300;

type Line = { speaker: string; text: string; cue: string };

export default async function BriefPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ err?: string; msg?: string }>;
}) {
  await requireStaff();
  const { id } = await params;
  const { err, msg } = await searchParams;
  const brief = await db.adBrief.findUnique({
    where: { id },
    include: {
      partner: true,
      files: { select: { id: true, name: true, mime: true } },
      scripts: { orderBy: { option: "asc" }, include: { audio: { select: { durationMs: true } } } },
    },
  });
  if (!brief) notFound();
  const rows: [string, string | null][] = [
    ["Main message", brief.message],
    ["Offer", brief.offer],
    ["Contact on air", brief.contactLine],
    ["Listeners", brief.audience],
    ["Tone", brief.tone],
    ["Style", STYLE_LABEL[brief.style] ?? brief.style],
    ["Avoid", brief.avoid],
    ["Notes", brief.notes],
  ];

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title={brief.title}
        am={brief.partner.name}
        action={<Link className="btn-ghost" href="/ads">← Ad studio</Link>}
      />
      <Notice err={err} msg={msg} />
      <section className="card">
        <h2 className="mb-3 font-semibold">Brief</h2>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-slate-500">{k}</dt>
              <dd className="whitespace-pre-wrap">{v}</dd>
            </div>
          ))}
          {brief.files.length > 0 && (
            <div className="contents">
              <dt className="text-slate-500">Material</dt>
              <dd>{brief.files.map((f) => f.name).join(", ")}</dd>
            </div>
          )}
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <form action={rewriteFromSaved}>
            <input type="hidden" name="id" value={brief.id} />
            {brief.scripts.at(-1) && <input type="hidden" name="fromScript" value={brief.scripts.at(-1)!.id} />}
            <SubmitButton pending="Writing… (up to 2 minutes)" disabled={!aiConfigured()}>
              {brief.scripts.length ? "↻ Rewrite from the saved documents and produce" : "Write the script and produce"}
            </SubmitButton>
          </form>
          {!aiConfigured() && <span className="text-sm text-amber-800">Needs a free GEMINI_API_KEY in the hosting settings.</span>}
          <form action={deleteBrief} className="ml-auto">
            <input type="hidden" name="id" value={brief.id} />
            <ConfirmButton message={`Delete the whole ad “${brief.title}”? Every version, recording, mixer setting, MP3 and the uploaded material are deleted for good.`}>
              Delete the whole ad
            </ConfirmButton>
          </form>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Script options</h2>
        {brief.scripts.length === 0 ? (
          <Empty>No script yet. Press “Write the script”.</Empty>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            {brief.scripts.map((s) => {
              const lines = s.lines as Line[];
              const st = SCRIPT_STATUS[s.status] ?? SCRIPT_STATUS.DRAFT;
              return (
                <article key={s.id} className="card flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">Option {s.option}</span>
                    <Badge tone="brand">{STYLE_LABEL[s.style] ?? s.style}</Badge>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </div>
                  <h3 className="font-semibold">{s.title}</h3>
                  {s.summaryEn && <p className="text-sm text-slate-600">{s.summaryEn}</p>}
                  <ol className="space-y-1 text-sm">
                    {lines.slice(0, 4).map((l, i) => (
                      <li key={i}><span className="font-medium text-brand-dark">{l.speaker}:</span> {l.text}</li>
                    ))}
                    {lines.length > 4 && <li className="text-slate-400">…{lines.length - 4} more lines</li>}
                  </ol>
                  <p className="mt-auto text-xs text-slate-500">
                    About {s.estSeconds} s of speech
                    {s.audio && ` · mixed spot ${(s.audio.durationMs / 1000).toFixed(1)} s`}
                  </p>
                  <Link className="btn text-center" href={`/ads/scripts/${s.id}`}>Open and produce</Link>
                  <form action={deleteScript}>
                    <input type="hidden" name="id" value={s.id} />
                    <ConfirmButton className="w-full text-center text-sm text-red-700 hover:underline" message={`Delete option ${s.option}, “${s.title}”, with its recordings and MP3?`}>
                      Delete this version
                    </ConfirmButton>
                  </form>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
