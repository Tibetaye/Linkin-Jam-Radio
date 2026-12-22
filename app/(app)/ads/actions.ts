"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { writeScripts } from "@/lib/ai/scriptWriter";
import { elevenConfigured, fallbackVoices, lineHash, musicBed, recordedHash, soundEffect, speak, voiceUsable } from "@/lib/ai/voices";
import { queuePartnerMessage } from "@/lib/messages";
import { appUrl } from "@/lib/appUrl";
import { COMPANY } from "@/lib/company";
import { MixSettingsSchema, readMixSettings } from "@/lib/mixSettings";

const MAX_UPLOAD = 4 * 1024 * 1024;
const OK_TYPES = [
  "application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif", "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

// Phones sometimes send files with no type, so fall back to the file extension.
function mimeOf(f: File) {
  if (f.type) return f.type;
  const ext = f.name.toLowerCase().split(".").pop();
  return (
    { pdf: "application/pdf", docx: OK_TYPES[7], txt: "text/plain", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as Record<string, string>
  )[ext ?? ""] ?? "";
}

function str(fd: FormData, key: string) {
  const v = String(fd.get(key) ?? "").trim();
  return v === "" ? null : v;
}

// "Upload partner information": saves the material and writes the production script straight away.
// A finished audio ad made elsewhere: no script to write or record, just the partner and a name.
// The audio itself is uploaded on the next page, in the browser.
export async function createFromAudio(fd: FormData) {
  await requireStaff();
  let partnerId = String(fd.get("partnerId") ?? "");
  const newName = str(fd, "newPartner");
  if (newName) partnerId = (await db.partner.create({ data: { name: newName } })).id;
  if (!partnerId) redirect(`/ads/new?err=Choose+a+partner+or+type+a+new+partner+name#audio`);
  const title = str(fd, "title") ?? "Radio ad";
  const brief = await db.adBrief.create({
    data: { partnerId, title, message: "A finished audio ad, uploaded.", style: "NARRATED" },
  });
  const script = await db.adScript.create({
    data: { briefId: brief.id, option: 1, title, style: "UPLOADED", characters: [], lines: [], estSeconds: 0, summaryEn: "Finished audio uploaded (made outside the studio)." },
  });
  redirect(`/ads/scripts/${script.id}?msg=${encodeURIComponent("Now upload the audio file.")}#upload`);
}

export async function createBrief(fd: FormData) {
  await requireStaff();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > MAX_UPLOAD) redirect(`/ads/new?err=Files+must+be+4+MB+or+less+in+total`);
  if (files.some((f) => !OK_TYPES.includes(mimeOf(f)))) redirect(`/ads/new?err=Upload+PDF,+Word+(.docx),+text+files+or+photos`);
  let partnerId = String(fd.get("partnerId") ?? "");
  const reuseFrom = str(fd, "reuseBrief");
  if (reuseFrom && !partnerId && !str(fd, "newPartner")) {
    partnerId = (await db.adBrief.findUnique({ where: { id: reuseFrom }, select: { partnerId: true } }))?.partnerId ?? "";
  }
  const newName = str(fd, "newPartner");
  if (newName) partnerId = (await db.partner.create({ data: { name: newName } })).id;
  if (!partnerId) redirect(`/ads/new?err=Choose+a+partner+or+type+a+new+partner+name`);
  // Reuse documents uploaded earlier for this partner, instead of uploading them again.
  const reuse = reuseFrom;
  const saved = reuse
    ? await db.briefFile.findMany({ where: { briefId: reuse, brief: { partnerId } }, select: { name: true, mime: true, data: true } })
    : [];
  const info = str(fd, "message");
  if (!info && files.length === 0 && saved.length === 0) redirect(`/ads/new?partner=${partnerId}&err=Upload+the+partner%27s+information+or+describe+the+offer`);
  const brief = await db.adBrief.create({
    data: {
      partnerId,
      title: str(fd, "title") ?? "Radio ad",
      message: info ?? "See the attached material.",
      contactLine: str(fd, "contactLine"),
      style: str(fd, "style") ?? "DRAMA",
      files: {
        create: [
          ...saved.map((f) => ({ name: f.name, mime: f.mime, data: f.data })),
          ...(await Promise.all(
            files.map(async (f) => ({ name: f.name, mime: mimeOf(f), data: new Uint8Array(await f.arrayBuffer()) })),
          )),
        ],
      },
    },
    include: { files: true, partner: true },
  });
  const res = await writeScripts(brief, brief.partner);
  if ("error" in res) redirect(`/ads/${brief.id}?err=${encodeURIComponent(res.error)}`);
  const o = res.options[0];
  if (res.company) await db.adBrief.update({ where: { id: brief.id }, data: { extracted: res.company as Prisma.InputJsonValue } });
  const script = await db.adScript.create({
    data: {
      briefId: brief.id,
      option: 1,
      title: o.title,
      style: o.style,
      characters: o.characters as Prisma.InputJsonValue,
      lines: o.lines as Prisma.InputJsonValue,
      musicMood: o.music_mood,
      summaryEn: o.english_summary,
      estSeconds: Math.round(o.estimated_seconds),
    },
  });
  redirect(`/ads/scripts/${script.id}`);
}

// Deletes the whole ad: the partner material, every script version, recordings and finished audio.
export async function deleteBrief(fd: FormData) {
  await requireStaff();
  const b = await db.adBrief.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, title: true } });
  if (b) await db.adBrief.delete({ where: { id: b.id } });
  revalidatePath("/ads");
  redirect(`/ads?msg=${encodeURIComponent(b ? `Deleted “${b.title}” and all its productions.` : "Already deleted.")}`);
}

// Deletes one production (a script version with its takes, mixer settings and finished MP3).
export async function deleteScript(fd: FormData) {
  await requireStaff();
  const s = await db.adScript.findUnique({ where: { id: String(fd.get("id")) }, select: { id: true, title: true, briefId: true } });
  if (!s) redirect("/ads");
  await db.adScript.delete({ where: { id: s.id } });
  const left = await db.adScript.count({ where: { briefId: s.briefId } });
  revalidatePath("/ads");
  const msg = encodeURIComponent(`Deleted the production “${s.title}”.`);
  redirect(left ? `/ads/${s.briefId}?msg=${msg}` : `/ads?msg=${msg}`);
}

// Deletes only the exported MP3 of a production; the script, takes and mixer stay.
export async function deleteAdAudio(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  await db.adAudio.deleteMany({ where: { scriptId: id } });
  redirect(`/ads/scripts/${id}?msg=${encodeURIComponent("Deleted the exported MP3. The recordings and mixer settings are kept.")}`);
}

export async function generateScripts(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const brief = await db.adBrief.findUniqueOrThrow({ where: { id }, include: { files: true, partner: true, scripts: true } });
  const res = await writeScripts(brief, brief.partner);
  if ("error" in res) redirect(`/ads/${id}?err=${encodeURIComponent(res.error)}`);
  if (res.company) await db.adBrief.update({ where: { id }, data: { extracted: res.company as Prisma.InputJsonValue } });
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

// One click: write a fresh script from the partner documents already saved with this brief
// (no upload again), keep the voices, music and mixer settings of the script it came from,
// and open it straight in the studio for audio production.
export async function rewriteFromSaved(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const fromScript = str(fd, "fromScript");
  const direction = str(fd, "direction");
  const style = str(fd, "style");
  const back = fromScript ? `/ads/scripts/${fromScript}` : `/ads/${id}`;
  const brief = await db.adBrief.findUnique({ where: { id }, include: { files: true, partner: true, scripts: { select: { option: true } } } });
  if (!brief) redirect(`/ads?err=${encodeURIComponent("That ad brief no longer exists.")}`);
  const source = fromScript ? await db.adScript.findUnique({ where: { id: fromScript } }) : null;
  const notes = [
    brief.notes,
    source ? `This is a rewrite. Write a fresh version, clearly different from the earlier script titled "${source.title}".` : null,
    direction ? `Producer's direction for this version: ${direction}` : null,
  ].filter(Boolean).join("\n");
  const res = await writeScripts({ ...brief, notes, style: style ?? brief.style }, brief.partner);
  if ("error" in res) redirect(`${back}?err=${encodeURIComponent(res.error)}`);
  if (res.company) await db.adBrief.update({ where: { id }, data: { extracted: res.company as Prisma.InputJsonValue } });
  const o = res.options[0];
  const script = await db.adScript.create({
    data: {
      briefId: id,
      option: brief.scripts.reduce((m, x) => Math.max(m, x.option), 0) + 1,
      title: o.title,
      style: o.style,
      characters: o.characters as Prisma.InputJsonValue,
      lines: o.lines as Prisma.InputJsonValue,
      musicMood: o.music_mood,
      summaryEn: o.english_summary,
      estSeconds: Math.round(o.estimated_seconds),
      ...(source?.voiceMap ? { voiceMap: source.voiceMap as Prisma.InputJsonValue } : {}),
      ...(source?.mixSettings ? { mixSettings: source.mixSettings as Prisma.InputJsonValue } : {}),
      musicId: source?.musicId ?? null,
    },
  });
  revalidatePath(`/ads/${id}`);
  const files = brief.files.length;
  redirect(`/ads/scripts/${script.id}?msg=${encodeURIComponent(`New script written from the saved ${files ? `documents (${files})` : "brief"}. Record or make the voices in the studio below and export.`)}#studio`);
}

type Line = { speaker: string; text: string; cue: string; sfx?: string };

export async function saveScript(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const count = Number(fd.get("count") ?? 0);
  const lines: Line[] = [];
  for (let i = 0; i < count; i++) {
    if (fd.get(`del_${i}`) === "on") continue;
    const text = String(fd.get(`text_${i}`) ?? "").trim();
    if (!text) continue;
    lines.push({
      speaker: String(fd.get(`speaker_${i}`) ?? "NARRATOR"),
      text,
      cue: String(fd.get(`cue_${i}`) ?? "").trim(),
      sfx: String(fd.get(`sfx_${i}`) ?? "").trim(),
    });
  }
  const newText = String(fd.get("text_new") ?? "").trim();
  if (newText) lines.push({ speaker: String(fd.get("speaker_new") ?? "NARRATOR"), text: newText, cue: String(fd.get("cue_new") ?? "").trim(), sfx: "" });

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
    if (existing?.textHash === hash || existing?.textHash === recordedHash(lines[i].text)) continue;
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
    include: { brief: { include: { partner: true } }, audio: { select: { id: true } } },
  });
  // This exact mix becomes the one audio the partner can play.
  await db.adAudio.updateMany({ where: { scriptId: id }, data: { releasedAt: new Date() } });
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
  await db.adAudio.updateMany({ where: { scriptId: id, releasedAt: null }, data: { releasedAt: new Date() } });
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

// ----- One-button production: voices, sound effects, music (called step by step from the page) -----

type Step = { ok: true } | { ok: false; error: string };
type Character = { name: string; gender: string };

async function voiceLibrary() {
  let voices = (await db.voice.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { createdAt: "asc" }] })).filter((v) => voiceUsable(v.elevenVoiceId));
  for (const g of ["female", "male"] as const) {
    if (!voices.some((v) => v.gender === g)) {
      const fb = fallbackVoices()[g];
      const existing = await db.voice.findFirst({ where: { elevenVoiceId: fb.elevenVoiceId } });
      if (!existing) await db.voice.create({ data: { ...fb, gender: g, kind: "STOCK" } });
      else if (!existing.active) await db.voice.update({ where: { id: existing.id }, data: { active: true } });
    }
  }
  voices = (await db.voice.findMany({ where: { active: true }, orderBy: [{ kind: "asc" }, { createdAt: "asc" }] })).filter(
    (v) => voiceUsable(v.elevenVoiceId),
  );
  return voices;
}

// Give every speaker a voice: by gender, a different voice per character where possible.
async function ensureVoiceMap(scriptId: string) {
  const s = await db.adScript.findUniqueOrThrow({ where: { id: scriptId } });
  const lines = s.lines as Line[];
  const chars = s.characters as Character[];
  const map = { ...((s.voiceMap ?? {}) as Record<string, string>) };
  const voices = await voiceLibrary();
  const used = new Set(Object.values(map));
  for (const sp of [...new Set(lines.map((l) => l.speaker))]) {
    if (map[sp] && voices.some((v) => v.id === map[sp])) continue;
    const gender = chars.find((c) => c.name === sp)?.gender ?? (sp === "NARRATOR" ? "male" : "female");
    const pool = voices.filter((v) => v.gender === gender);
    const pick = pool.find((v) => !used.has(v.id)) ?? pool[0] ?? voices[0];
    if (!pick) continue; // no voice service set up: lines must be recorded in the app
    map[sp] = pick.id;
    used.add(pick.id);
  }
  await db.adScript.update({ where: { id: scriptId }, data: { voiceMap: map } });
  return { lines, map, voices };
}

export async function produceVoices(scriptId: string): Promise<Step> {
  await requireStaff();
  const { lines, map, voices } = await ensureVoiceMap(scriptId);
  const have = await db.lineAudio.findMany({ where: { scriptId }, select: { lineIndex: true, textHash: true } });
  for (let i = 0; i < lines.length; i++) {
    const current = have.find((a) => a.lineIndex === i)?.textHash;
    if (current === recordedHash(lines[i].text)) continue; // recorded by a voice actor
    const voice = voices.find((v) => v.id === map[lines[i].speaker]);
    if (!voice) {
      return {
        ok: false,
        error: `Line ${i + 1} (${lines[i].speaker}) has no recording yet. Record it under “Record the voices”, or add a free Azure voice key.`,
      };
    }
    const hash = lineHash(lines[i].text, voice.elevenVoiceId);
    if (current === hash) continue;
    const res = await speak(lines[i].text, voice.elevenVoiceId);
    if ("error" in res) return { ok: false, error: res.error };
    await db.lineAudio.upsert({
      where: { scriptId_lineIndex: { scriptId, lineIndex: i } },
      create: { scriptId, lineIndex: i, textHash: hash, mime: res.mime, data: new Uint8Array(res.data) },
      update: { textHash: hash, mime: res.mime, data: new Uint8Array(res.data) },
    });
  }
  await db.lineAudio.deleteMany({ where: { scriptId, lineIndex: { gte: lines.length } } });
  return { ok: true };
}

export async function produceEffectsAndMusic(scriptId: string): Promise<Step> {
  await requireStaff();
  const s = await db.adScript.findUniqueOrThrow({ where: { id: scriptId }, include: { clips: { select: { kind: true, lineIndex: true, textHash: true } } } });
  const lines = s.lines as Line[];
  const has = (kind: string, i: number, hash: string) => s.clips.some((c) => c.kind === kind && c.lineIndex === i && c.textHash === hash);
  const save = async (kind: string, i: number, hash: string, res: { mime: string; data: Buffer }) => {
    await db.soundClip.upsert({
      where: { scriptId_kind_lineIndex: { scriptId, kind, lineIndex: i } },
      create: { scriptId, kind, lineIndex: i, textHash: hash, mime: res.mime, data: new Uint8Array(res.data) },
      update: { textHash: hash, mime: res.mime, data: new Uint8Array(res.data) },
    });
  };
  const eleven = elevenConfigured();
  for (let i = 0; i < lines.length && eleven; i++) {
    const fx = (lines[i].sfx ?? "").trim();
    if (!fx) continue;
    const hash = lineHash(fx, "sfx");
    if (has("SFX", i, hash)) continue;
    const res = await soundEffect(fx, 3);
    if ("error" in res) return { ok: false, error: res.error };
    await save("SFX", i, hash, res);
  }
  if (eleven) {
    await db.soundClip.deleteMany({
      where: { scriptId, kind: "SFX", lineIndex: { notIn: lines.map((l, i) => ((l.sfx ?? "").trim() ? i : -2)) } },
    });
  }
  const builtIn = readMixSettings(s.mixSettings, []).music.builtIn;
  if (builtIn) {
    // the built-in music bed is made in the browser
  } else if (!s.musicId && !eleven && !s.clips.some((c) => c.kind === "MUSIC")) {
    // Free route: use one of your uploaded music tracks, matching the mood when possible.
    const tracks = await db.musicTrack.findMany({ select: { id: true, mood: true }, orderBy: { createdAt: "asc" } });
    const pick = tracks.find((t) => t.mood === s.musicMood) ?? tracks[0];
    if (pick) await db.adScript.update({ where: { id: scriptId }, data: { musicId: pick.id } });
  } else if (!s.musicId && eleven) {
    const mood = s.musicMood ?? "warm";
    const hash = lineHash(mood, "music");
    if (!has("MUSIC", -1, hash)) {
      const res = await musicBed(mood, 62);
      if ("error" in res) return { ok: false, error: res.error };
      await save("MUSIC", -1, hash, res);
    }
  }
  return { ok: true };
}

export async function productionManifest(scriptId: string) {
  await requireStaff();
  const s = await db.adScript.findUniqueOrThrow({
    where: { id: scriptId },
    include: { lineAudio: { select: { lineIndex: true, textHash: true } }, clips: { select: { id: true, kind: true, lineIndex: true } } },
  });
  const lines = s.lines as Line[];
  const v = Date.now();
  const music = s.musicId
    ? `/api/ads/music/${s.musicId}`
    : (() => {
        const c = s.clips.find((x) => x.kind === "MUSIC");
        return c ? `/api/ads/clip/${c.id}?v=${v}` : null;
      })();
  const settings = readMixSettings(s.mixSettings, [...new Set(lines.map((l) => l.speaker))]);
  return {
    mood: s.musicMood ?? "warm",
    speakers: lines.map((l) => l.speaker),
    // a line counts as ready when its recording is for the current text, or a machine voice was made for it
    has: lines.map((l, i) => {
      const a = s.lineAudio.find((x) => x.lineIndex === i);
      return Boolean(a) && (a!.textHash === recordedHash(l.text) || !a!.textHash.startsWith("rec:"));
    }),
    lines: lines.map((_, i) => `/api/ads/line/${scriptId}/${i}?v=${v}`),
    sfx: lines.map((_, i) => {
      const c = s.clips.find((x) => x.kind === "SFX" && x.lineIndex === i);
      return c ? `/api/ads/clip/${c.id}?v=${v}` : null;
    }),
    music: settings.music.builtIn ? null : music,
    settings,
  };
}

// ----- The studio: takes, mixer settings, music choice -----

async function applyTake(take: { scriptId: string; lineIndex: number; textHash: string; mime: string; data: Uint8Array<ArrayBuffer> }) {
  await db.lineAudio.upsert({
    where: { scriptId_lineIndex: { scriptId: take.scriptId, lineIndex: take.lineIndex } },
    create: { scriptId: take.scriptId, lineIndex: take.lineIndex, textHash: take.textHash, mime: take.mime, data: take.data },
    update: { textHash: take.textHash, mime: take.mime, data: take.data },
  });
}

// A voice actor records one line in the voice booth. Every recording is kept as a take; the newest is used.
export async function saveRecordedLine(fd: FormData): Promise<Step> {
  await requireStaff();
  const scriptId = String(fd.get("scriptId"));
  const i = Number(fd.get("line"));
  const file = fd.get("audio");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "The recording is empty. Try again." };
  if (file.size > MAX_UPLOAD) return { ok: false, error: "The recording is too long." };
  const s = await db.adScript.findUniqueOrThrow({ where: { id: scriptId } });
  const lines = s.lines as Line[];
  if (!lines[i]) return { ok: false, error: "That line no longer exists." };
  const data = new Uint8Array(await file.arrayBuffer());
  const mime = (file.type || "audio/webm").split(";")[0];
  const textHash = recordedHash(lines[i].text);
  const durationMs = Math.max(0, Math.min(600000, Math.round(Number(fd.get("durationMs") ?? 0)) || 0));
  await db.$transaction([
    db.lineTake.updateMany({ where: { scriptId, lineIndex: i }, data: { starred: false } }),
    db.lineTake.create({ data: { scriptId, lineIndex: i, textHash, mime, data, durationMs, starred: true } }),
  ]);
  await applyTake({ scriptId, lineIndex: i, textHash, mime, data });
  return { ok: true };
}

export type TakeInfo = { id: string; lineIndex: number; takeNo: number; durationMs: number; starred: boolean; current: boolean };

export async function listTakes(scriptId: string): Promise<TakeInfo[]> {
  await requireStaff();
  const s = await db.adScript.findUniqueOrThrow({ where: { id: scriptId } });
  const lines = s.lines as Line[];
  let takes = await db.lineTake.findMany({
    where: { scriptId },
    select: { id: true, lineIndex: true, durationMs: true, starred: true, textHash: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  // Recordings made before the studio existed become take 1.
  const old = await db.lineAudio.findMany({ where: { scriptId, textHash: { startsWith: "rec:" } } });
  const missing = old.filter((a) => !takes.some((t) => t.lineIndex === a.lineIndex));
  if (missing.length) {
    await db.lineTake.createMany({
      data: missing.map((a) => ({ scriptId, lineIndex: a.lineIndex, textHash: a.textHash, mime: a.mime, data: a.data, starred: true })),
    });
    takes = await db.lineTake.findMany({
      where: { scriptId },
      select: { id: true, lineIndex: true, durationMs: true, starred: true, textHash: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  }
  const count: Record<number, number> = {};
  return takes.map((t) => ({
    id: t.id,
    lineIndex: t.lineIndex,
    takeNo: (count[t.lineIndex] = (count[t.lineIndex] ?? 0) + 1),
    durationMs: t.durationMs,
    starred: t.starred,
    current: Boolean(lines[t.lineIndex]) && t.textHash === recordedHash(lines[t.lineIndex].text),
  }));
}

// ★ Keep this take: it becomes the recording used in the mix.
export async function chooseTake(takeId: string): Promise<Step> {
  await requireStaff();
  const t = await db.lineTake.findUnique({ where: { id: takeId } });
  if (!t) return { ok: false, error: "That take no longer exists." };
  const s = await db.adScript.findUniqueOrThrow({ where: { id: t.scriptId } });
  const line = (s.lines as Line[])[t.lineIndex];
  if (!line || t.textHash !== recordedHash(line.text)) {
    return { ok: false, error: "This take was recorded for an older version of the line. Record it again." };
  }
  await db.$transaction([
    db.lineTake.updateMany({ where: { scriptId: t.scriptId, lineIndex: t.lineIndex }, data: { starred: false } }),
    db.lineTake.update({ where: { id: t.id }, data: { starred: true } }),
  ]);
  await applyTake(t);
  return { ok: true };
}

export async function deleteTake(takeId: string): Promise<Step> {
  await requireStaff();
  const t = await db.lineTake.findUnique({ where: { id: takeId } });
  if (!t) return { ok: true };
  await db.lineTake.delete({ where: { id: t.id } });
  if (t.starred) {
    const next = await db.lineTake.findFirst({
      where: { scriptId: t.scriptId, lineIndex: t.lineIndex, textHash: t.textHash },
      orderBy: { createdAt: "desc" },
    });
    if (next) {
      await db.lineTake.update({ where: { id: next.id }, data: { starred: true } });
      await applyTake(next);
    } else {
      await db.lineAudio.deleteMany({ where: { scriptId: t.scriptId, lineIndex: t.lineIndex, textHash: { startsWith: "rec:" } } });
    }
  }
  return { ok: true };
}

export async function saveMixSettings(scriptId: string, settings: unknown): Promise<Step> {
  await requireStaff();
  const parsed = MixSettingsSchema.safeParse(settings);
  if (!parsed.success) return { ok: false, error: "Those mixer settings could not be saved." };
  await db.adScript.update({ where: { id: scriptId }, data: { mixSettings: parsed.data as Prisma.InputJsonValue } });
  return { ok: true };
}

// Music for the ad: "auto" (matched by mood or made to fit), "builtin" (the built-in music bed), or one of your tracks.
export async function setStudioMusic(scriptId: string, choice: string): Promise<Step> {
  await requireStaff();
  const s = await db.adScript.findUniqueOrThrow({ where: { id: scriptId } });
  const lines = s.lines as Line[];
  const settings = readMixSettings(s.mixSettings, [...new Set(lines.map((l) => l.speaker))]);
  settings.music.builtIn = choice === "builtin";
  let musicId: string | null = null;
  if (choice !== "auto" && choice !== "builtin") {
    const track = await db.musicTrack.findUnique({ where: { id: choice }, select: { id: true } });
    if (!track) return { ok: false, error: "That music track no longer exists." };
    musicId = track.id;
  }
  await db.adScript.update({ where: { id: scriptId }, data: { musicId, mixSettings: settings as Prisma.InputJsonValue } });
  return { ok: true };
}
