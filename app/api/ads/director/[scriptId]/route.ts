import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { unauthorized } from "@/lib/audioResponse";
import { directorReview, type SavedNotes } from "@/lib/ai/director";

// The production director reviews the script, the takes (sent from the studio as small MP3s) and the mix.
export const maxDuration = 300;

type Line = { speaker: string; text: string; cue: string };

const MAX = 4 * 1024 * 1024;

export async function POST(req: Request, { params }: { params: Promise<{ scriptId: string }> }) {
  if (!(await currentStaff())) return unauthorized();
  const { scriptId } = await params;
  const s = await db.adScript.findUnique({ where: { id: scriptId }, include: { brief: true } });
  if (!s) return Response.json({ error: "Script not found" }, { status: 404 });
  const fd = await req.formData();
  const scopeRaw = String(fd.get("scope") ?? "all");
  const lines = s.lines as Line[];
  const scope: "all" | number = scopeRaw === "all" ? "all" : Number(scopeRaw);
  if (scope !== "all" && !(scope >= 0 && scope < lines.length)) return Response.json({ error: "No such line" }, { status: 400 });
  const stats = JSON.parse(String(fd.get("stats") ?? "{}")) as Record<string, string>;
  const keys = JSON.parse(String(fd.get("keys") ?? "{}")) as Record<string, string>;
  let size = 0;
  const takes: { line: number; mime: string; data: Buffer; stats: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const f = fd.get(`line_${i}`);
    if (!(f instanceof File) || f.size === 0) continue;
    size += f.size;
    takes.push({ line: i, mime: "audio/mp3", data: Buffer.from(await f.arrayBuffer()), stats: stats[`line_${i}`] ?? "" });
  }
  const m = fd.get("mix");
  let mix: { mime: string; data: Buffer; stats: string } | null = null;
  if (m instanceof File && m.size > 0) {
    size += m.size;
    mix = { mime: "audio/mp3", data: Buffer.from(await m.arrayBuffer()), stats: stats.mix ?? "" };
  }
  if (size > MAX) return Response.json({ error: "The recordings are too large to review at once." }, { status: 413 });

  const review = await directorReview({
    scope,
    style: s.style,
    title: s.title,
    facts: s.brief.extracted,
    lines,
    characters: (s.characters ?? []) as { name: string; gender: string; description: string }[],
    takes,
    mix,
  });
  if ("error" in review) return Response.json({ error: review.error }, { status: 502 });

  // A one-line review updates that line's note and keeps the rest of the last full review.
  const prev = (s.directorNotes ?? null) as SavedNotes | null;
  let saved: SavedNotes;
  if (scope === "all" || !prev) {
    saved = { ...review, at: Date.now(), takeKeys: Object.fromEntries(Object.entries(keys).map(([k, v]) => [Number(k), v])) };
    if (scope !== "all") saved.lines = review.lines.filter((l) => l.line === scope + 1);
  } else {
    const note = review.lines.find((l) => l.line === scope + 1) ?? review.lines[0];
    saved = {
      ...prev,
      lines: [...prev.lines.filter((l) => l.line !== scope + 1), ...(note ? [{ ...note, line: scope + 1 }] : [])].sort((a, b) => a.line - b.line),
      takeKeys: { ...prev.takeKeys, [scope]: keys[String(scope)] ?? "" },
    };
  }
  await db.adScript.update({ where: { id: scriptId }, data: { directorNotes: saved as unknown as Prisma.InputJsonValue } });
  return Response.json({ notes: saved });
}
