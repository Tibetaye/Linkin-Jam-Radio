import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { audioResponse, unauthorized } from "@/lib/audioResponse";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaff())) return unauthorized();
  const { id } = await params;
  const t = await db.musicTrack.findUnique({ where: { id } });
  if (!t) return new Response("Not found", { status: 404 });
  return audioResponse(t.data, t.mime, "private, max-age=86400");
}
