import { db } from "@/lib/db";
import { audioResponse } from "@/lib/audioResponse";
import { partnerMayHear } from "@/lib/sharedAd";

// Public: the approval token in the link is the partner's key to their own spot.
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await db.adScript.findUnique({ where: { approvalToken: token }, include: { audio: true } });
  if (!s?.audio || !(await partnerMayHear(s.id))) return new Response("Not found", { status: 404 });
  return audioResponse(s.audio.data, s.audio.mime);
}
