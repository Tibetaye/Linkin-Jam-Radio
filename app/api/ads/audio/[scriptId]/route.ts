import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { currentPartnerUser, currentStaff } from "@/lib/auth";
import { audioResponse, unauthorized } from "@/lib/audioResponse";
import { partnerMayHear } from "@/lib/sharedAd";

// The mixer encodes MP3 at a constant 192 kbps, so the size gives the length.
const KBPS = 192;
const MAX_MS = 60_000;

export async function GET(_req: Request, { params }: { params: Promise<{ scriptId: string }> }) {
  const { scriptId } = await params;
  if (!(await currentStaff())) {
    // A signed-in partner may play only their own company's final mix, the one the company sent them.
    const partner = await currentPartnerUser();
    if (!partner) return unauthorized();
    const owner = await db.adScript.findUnique({ where: { id: scriptId }, select: { brief: { select: { partnerId: true } } } });
    if (owner?.brief.partnerId !== partner.partnerId || !(await partnerMayHear(scriptId))) return new Response("Not found", { status: 404 });
  }
  const a = await db.adAudio.findUnique({ where: { scriptId } });
  if (!a) return new Response("Not found", { status: 404 });
  return audioResponse(a.data, a.mime);
}

export async function POST(req: Request, { params }: { params: Promise<{ scriptId: string }> }) {
  if (!(await currentStaff())) return unauthorized();
  const { scriptId } = await params;
  const script = await db.adScript.findUnique({ where: { id: scriptId } });
  if (!script) return Response.json({ error: "Script not found" }, { status: 404 });
  const data = new Uint8Array(await req.arrayBuffer());
  if (data.byteLength < 1000 || data.byteLength > 4 * 1024 * 1024) {
    return Response.json({ error: "The mixed file is empty or too large." }, { status: 400 });
  }
  const claimed = Number(req.headers.get("x-duration-ms") ?? 0);
  const fromSize = Math.round((data.byteLength * 8) / KBPS);
  const durationMs = Math.max(claimed, fromSize - 200);
  if (!claimed || durationMs > MAX_MS) {
    return Response.json({ error: "The spot is longer than 60 seconds. Shorten the script and mix again." }, { status: 400 });
  }
  const editedAt = req.headers.get("x-edited") === "1" ? new Date() : null;
  await db.adAudio.upsert({
    where: { scriptId },
    create: { scriptId, mime: "audio/mpeg", data, durationMs: claimed, editedAt },
    // A new mix is not the partner's until it is sent again.
    update: { mime: "audio/mpeg", data, durationMs: claimed, createdAt: new Date(), releasedAt: null, editedAt },
  });
  revalidatePath(`/ads/scripts/${scriptId}`);
  return Response.json({ ok: true, durationMs: claimed });
}
