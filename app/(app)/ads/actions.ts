"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { writeScripts } from "@/lib/ai/scriptWriter";
import { lineHash, speak } from "@/lib/ai/voices";
import { queuePartnerMessage } from "@/lib/messages";
import { appUrl } from "@/lib/appUrl";
import { COMPANY } from "@/lib/company";

const MAX_UPLOAD = 4 * 1024 * 1024;
const OK_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];

function str(fd: FormData, key: string) {
  const v = String(fd.get(key) ?? "").trim();
  return v === "" ? null : v;
}

export async function createBrief(fd: FormData) {
  await requireStaff();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const total = files.reduce((s, f) => s + f.size, 0);
  const partnerId = String(fd.get("partnerId"));
  if (total > MAX_UPLOAD) redirect(`/ads/new?partner=${partnerId}&err=Files+must+be+4+MB+or+less+in+total`);
  if (files.some((f) => !OK_TYPES.includes(f.type))) redirect(`/ads/new?partner=${partnerId}&err=Upload+PDFs+or+photos+only`);
  const brief = await db.adBrief.create({
    data: {
      partnerId,
      title: str(fd, "title") ?? "New ad",
      message: str(fd, "message") ?? "",
      offer: str(fd, "offer"),
      contactLine: str(fd, "contactLine"),
      audience: str(fd, "audience"),
      tone: str(fd, "tone"),
      style: str(fd, "style") ?? "DRAMA",
      avoid: str(fd, "avoid"),
      notes: str(fd, "notes"),
      files: {
        create: await Promise.all(
          files.map(async (f) => ({ name: f.name, mime: f.type, data: Buffer.from(await f.arrayBuffer()) })),
        ),
      },
    },
  });
  redirect(`/ads/${brief.id}`);
}

export async function deleteBrief(fd: FormData) {
  await requireStaff();
  await db.adBrief.delete({ where: { id: String(fd.get("id")) } });
  redirect("/ads");
}

export async function generateScripts(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const brief = await db.adBrief.findUniqueOrThrow({ where: { id }, include: { files: true, partner: true, scripts: true } });
  const res = await writeScripts(brief, brief.partner);
  if ("error" in res) redirect(`/ads/${id}?err=${encodeURIComponent(res.error)}`);
  const start = brief.scripts.reduce((m, s) => Math.max(m, s.option), 0);
  await db.adScript.createMany({
    data: res.options.map((o, i) => ({
      briefId: id,
      option: start + i + 1,
      title: o.title,
      style: o.style,
      characters: o.characters as Prisma.InputJsonValue,
      lines: o.lines as Prisma.InputJsonValue,
      musicMood: o.music_mood,
      summaryEn: o.english_summary,
      estSeconds: Math.round(o.estimated_seconds),
    })),
  });
  revalidatePath(`/ads/${id}`);
  redirect(`/ads/${id}`);
}

type Line = { speaker: string; text: string; cue: string };

export async function saveScript(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const count = Number(fd.get("count") ?? 0);
  const lines: Line[] = [];
  for (let i = 0; i < count; i++) {
    if (fd.get(`del_${i}`) === "on") continue;
    const text = String(fd.get(`text_${i}`) ?? "").trim();
    if (!text) continue;
    lines.push({ speaker: String(fd.get(`speaker_${i}`) ?? "NARRATOR"), text, cue: String(fd.get(`cue_${i}`) ?? "").trim() });
  }
  const newText = String(fd.get("text_new") ?? "").trim();
  if (newText) lines.push({ speaker: String(fd.get("speaker_new") ?? "NARRATOR"), text: newText, cue: String(fd.get("cue_new") ?? "").trim() });

  const speakers = [...new Set(lines.map((l) => l.speaker))];
  const voiceMap: Record<string, string> = {};
  for (const sp of speakers) {
    const v = String(fd.get(`voice_${sp}`) ?? "");
    if (v) voiceMap[sp] = v;
  }
  const musicId = String(fd.get("musicId") ?? "") || null;
  const before = await db.adScript.findUniqueOrThrow({ where: { id } });
  const changed =
    JSON.stringify(before.lines) !== JSON.stringify(lines) ||
    JSON.stringify(before.voiceMap ?? {}) !== JSON.stringify(voiceMap) ||
    before.musicId !== musicId;
  const script = await db.adScript.update({
    where: { id },
    data: {
      title: str(fd, "title") ?? "Script",
      lines: lines as Prisma.InputJsonValue,
      voiceMap,
      musicId,
      // An edited script needs a new mix and a fresh approval.
      ...(changed ? { status: "DRAFT" } : {}),
    },
  });
  if (changed) await db.adAudio.deleteMany({ where: { scriptId: id } });
  // Lines that moved or were removed no longer match their audio.
  await db.lineAudio.deleteMany({ where: { scriptId: id, lineIndex: { gte: lines.length } } });
  revalidatePath(`/ads/scripts/${id}`);
  redirect(`/ads/scripts/${script.id}?msg=Saved`);
}

export async function generateVoices(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const script = await db.adScript.findUniqueOrThrow({ where: { id }, include: { lineAudio: true } });
  const lines = script.lines as Line[];
  const voiceMap = (script.voiceMap ?? {}) as Record<string, string>;
  const voices = await db.voice.findMany();
  const missing = [...new Set(lines.map((l) => l.speaker))].filter((sp) => !voiceMap[sp]);
  if (missing.length) redirect(`/ads/scripts/${id}?err=${encodeURIComponent(`Choose a voice for ${missing.join(", ")} first.`)}`);

  let made = 0;
  for (let i = 0; i < lines.length; i++) {
    const voice = voices.find((v) => v.id === voiceMap[lines[i].speaker]);
    if (!voice) redirect(`/ads/scripts/${id}?err=A+chosen+voice+no+longer+exists`);
    const hash = lineHash(lines[i].text, voice.elevenVoiceId);
    const existing = script.lineAudio.find((a) => a.lineIndex === i);
    if (existing?.textHash === hash) continue;
    const res = await speak(lines[i].text, voice.elevenVoiceId);
    if ("error" in res) redirect(`/ads/scripts/${id}?err=${encodeURIComponent(res.error)}`);
    await db.lineAudio.upsert({
      where: { scriptId_lineIndex: { scriptId: id, lineIndex: i } },
      create: { scriptId: id, lineIndex: i, textHash: hash, mime: res.mime, data: new Uint8Array(res.data) },
      update: { textHash: hash, mime: res.mime, data: new Uint8Array(res.data) },
    });
    made++;
  }
  revalidatePath(`/ads/scripts/${id}`);
  redirect(`/ads/scripts/${id}?msg=${encodeURIComponent(made ? `Made ${made} voice line${made === 1 ? "" : "s"}. Mix the spot below.` : "All lines already have voices.")}`);
}

export async function sendForApproval(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const script = await db.adScript.update({
    where: { id },
    data: { status: "SENT", feedback: null },
    include: { brief: { include: { partner: true } }, audio: true },
  });
  const link = `${await appUrl()}/approve/${script.approvalToken}`;
  await queuePartnerMessage(
    script.brief.partnerId,
    "APPROVAL",
    `Hello ${script.brief.partner.name}, your radio ad "${script.brief.title}" is ready for you to ${script.audio ? "listen to" : "read"} and approve: ${link} . ${COMPANY.name}.`,
  );
  redirect(`/ads/scripts/${id}?msg=${encodeURIComponent(`Approval link queued for the partner: ${link}`)}`);
}

export async function markApproved(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  await db.adScript.update({ where: { id }, data: { status: "APPROVED" } });
  redirect(`/ads/scripts/${id}?msg=Marked+approved`);
}

// ----- Voices and music -----

export async function addVoice(fd: FormData) {
  await requireStaff();
  const kind = str(fd, "kind") ?? "STOCK";
  if (kind === "CLONED" && fd.get("consent") !== "on") {
    redirect("/ads/voices?err=A+cloned+voice+needs+the+actor%27s+written+consent+on+file");
  }
  await db.voice.create({
    data: {
      name: str(fd, "name") ?? "Voice",
      elevenVoiceId: str(fd, "elevenVoiceId") ?? "",
      gender: str(fd, "gender") ?? "female",
      kind,
      consentNote: str(fd, "consentNote"),
    },
  });
  revalidatePath("/ads/voices");
  redirect("/ads/voices");
}

export async function toggleVoice(fd: FormData) {
  await requireStaff();
  const v = await db.voice.findUniqueOrThrow({ where: { id: String(fd.get("id")) } });
  await db.voice.update({ where: { id: v.id }, data: { active: !v.active } });
  redirect("/ads/voices");
}

export async function addMusic(fd: FormData) {
  await requireStaff();
  const f = fd.get("file");
  if (!(f instanceof File) || f.size === 0) redirect("/ads/music?err=Choose+a+music+file");
  if (f.size > MAX_UPLOAD) redirect("/ads/music?err=Music+files+must+be+4+MB+or+less");
  if (!["audio/mpeg", "audio/wav", "audio/x-wav", "audio/wave", "audio/mp3"].includes(f.type)) {
    redirect("/ads/music?err=Upload+an+MP3+or+WAV+file");
  }
  await db.musicTrack.create({
    data: {
      name: str(fd, "name") ?? f.name,
      mood: str(fd, "mood") ?? "warm",
      licence: str(fd, "licence"),
      mime: f.type === "audio/mp3" ? "audio/mpeg" : f.type,
      data: Buffer.from(await f.arrayBuffer()),
    },
  });
  redirect("/ads/music");
}

export async function deleteMusic(fd: FormData) {
  await requireStaff();
  await db.musicTrack.delete({ where: { id: String(fd.get("id")) } });
  redirect("/ads/music");
}
