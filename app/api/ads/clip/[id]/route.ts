import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { audioResponse, unauthorized } from "@/lib/audioResponse";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentStaff())) return unauthorized();
  const { id } = await params;
  const c = await db.soundClip.findUnique({ where: { id } });
  if (!c) return new Response("Not found", { status: 404 });
  return audioResponse(c.data, c.mime);
}
