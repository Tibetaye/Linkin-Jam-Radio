import { db } from "@/lib/db";
import { currentStaff } from "@/lib/auth";
import { audioResponse, unauthorized } from "@/lib/audioResponse";

export async function GET(_req: Request, { params }: { params: Promise<{ scriptId: string; i: string }> }) {
  if (!(await currentStaff())) return unauthorized();
  const { scriptId, i } = await params;
  const a = await db.lineAudio.findUnique({ where: { scriptId_lineIndex: { scriptId, lineIndex: Number(i) } } });
  if (!a) return new Response("Not found", { status: 404 });
  return audioResponse(a.data, a.mime);
}
