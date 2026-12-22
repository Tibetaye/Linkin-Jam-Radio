import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { unauthorized } from "@/lib/audioResponse";

// A music bed, already shortened and turned into an MP3 in the browser (so large files never hit the 4.5 MB request limit).
export async function POST(req: Request) {
  if (!(await currentStaff())) return unauthorized();
  const data = new Uint8Array(await req.arrayBuffer());
  if (data.byteLength < 1000 || data.byteLength > 4 * 1024 * 1024) return Response.json({ error: "The music file is empty or too large." }, { status: 400 });
  const h = (k: string) => decodeURIComponent(req.headers.get(k) ?? "").trim().slice(0, 200);
  const t = await db.musicTrack.create({
    data: { name: h("x-name") || "Music", mood: h("x-mood") || "warm", licence: h("x-licence") || null, mime: "audio/mpeg", data },
    select: { id: true },
  });
  revalidatePath("/ads/music");
  return Response.json({ ok: true, id: t.id });
}
