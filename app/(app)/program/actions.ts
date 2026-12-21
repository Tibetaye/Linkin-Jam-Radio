"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { addDays, todayIso, weekday } from "@/lib/dates";
import { SHOWS, type ShowCode } from "@/lib/shows";
import { findWeeklyTopics, writeSegment } from "@/lib/ai/programWriter";

// The next date this show airs, today included.
export async function nextAirDate(show: ShowCode) {
  const today = todayIso();
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    if (weekday(d) === SHOWS[show].weekday) return d;
  }
  return today;
}

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

// Step 1: search and pick this week's 5 or 6 topics (replaces any earlier picks for that date).
export async function prepareTopics(show: ShowCode): Promise<Result<{ date: string; count: number }>> {
  await requireStaff();
  if (!(show in SHOWS)) return { ok: false, error: "Unknown show" };
  const date = await nextAirDate(show);
  const res = await findWeeklyTopics(show, date);
  if ("error" in res) return { ok: false, error: res.error };
  const ep = await db.episode.upsert({ where: { airDate: date }, create: { airDate: date, show }, update: {} });
  await db.topic.deleteMany({ where: { episodeId: ep.id } });
  await db.topic.createMany({
    data: res.topics.map((t, i) => ({
      episodeId: ep.id,
      position: i + 1,
      title: t.title,
      brief: t.summary,
      sourceNote: t.sources,
      region: "region" in t ? (t.region as string) : null,
    })),
  });
  revalidatePath("/program");
  return { ok: true, date, count: res.topics.length };
}

// Used by the page to recover when a phone drops a long request: the work may still finish on the server.
export async function programProgress(date: string) {
  await requireStaff();
  const ep = await db.episode.findUnique({ where: { airDate: date }, include: { topics: { orderBy: { position: "asc" } } } });
  return (ep?.topics ?? []).map((t) => ({ position: t.position, updatedAt: t.updatedAt.getTime(), hasScript: Boolean(t.script) }));
}

// Step 2: write the Amharic analysis for one topic.
export async function writeTopicAnalysis(date: string, position: number): Promise<Result<object>> {
  await requireStaff();
  const ep = await db.episode.findUnique({ where: { airDate: date }, include: { topics: true } });
  const t = ep?.topics.find((x) => x.position === position);
  if (!ep || !t) return { ok: false, error: "Topic not found" };
  const res = await writeSegment({
    show: ep.show as ShowCode,
    airDate: date,
    position,
    total: ep.topics.length,
    title: t.title,
    brief: t.brief,
    sourceNote: t.sourceNote,
    otherTitles: ep.topics.filter((x) => x.id !== t.id).map((x) => x.title),
  });
  if ("error" in res) return { ok: false, error: res.error };
  await db.topic.update({
    where: { id: t.id },
    data: {
      script: `${res.title_am}\n\n${res.script}`,
      facts: res.facts as Prisma.InputJsonValue,
      estMinutes: Math.round(res.estimated_minutes * 10) / 10,
      status: "DRAFTED",
    },
  });
  revalidatePath(`/program/${date}`);
  return { ok: true };
}

export async function saveTopic(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const id = String(fd.get("id"));
  await db.topic.update({
    where: { id },
    data: { script: String(fd.get("script") ?? "").trim() || null, status: String(fd.get("status") ?? "DRAFTED") },
  });
  revalidatePath(`/program/${date}`);
  redirect(`/program/${date}?msg=Saved`);
}

// Deletes an old program (its topics, scripts and news list). Ad bookings on that date are kept.
export async function deleteEpisode(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  await db.episode.deleteMany({ where: { airDate: date } });
  revalidatePath("/program");
  redirect(`/program?msg=${encodeURIComponent(`Deleted the program of ${date}.`)}`);
}
