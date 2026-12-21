"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { weekday } from "@/lib/dates";
import { showForWeekday, type ShowCode } from "@/lib/shows";
import { findNews, suggestTopics, writeSegment } from "@/lib/ai/programWriter";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const back = (date: string, q = "") => redirect(`/program/${date}${q}`);
const err = (date: string, m: string) => back(date, `?err=${encodeURIComponent(m)}`);

async function episodeFor(date: string) {
  if (!ISO.test(date)) redirect("/program");
  const show = showForWeekday(weekday(date));
  if (!show) redirect("/program");
  return db.episode.upsert({ where: { airDate: date }, create: { airDate: date, show }, update: {}, include: { topics: true } });
}

export async function gatherNews(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  const res = await findNews(date);
  if ("error" in res) err(date, res.error);
  else {
    await db.newsItem.deleteMany({ where: { episodeId: ep.id, region: { not: "IDEA" } } });
    await db.newsItem.createMany({
      data: res.stories.map((s) => ({
        episodeId: ep.id, title: s.title, summary: s.summary, source: s.source, url: s.url || null, region: s.region, why: s.why,
      })),
    });
  }
  revalidatePath(`/program/${date}`);
  back(date, "#news");
}

export async function getIdeas(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  const recent = await db.topic.findMany({
    where: { episode: { show: ep.show, airDate: { lt: date } } },
    orderBy: { updatedAt: "desc" },
    take: 16,
    select: { title: true },
  });
  const res = await suggestTopics(ep.show as ShowCode, date, recent.map((t) => t.title));
  if ("error" in res) err(date, res.error);
  else {
    await db.newsItem.deleteMany({ where: { episodeId: ep.id, region: "IDEA" } });
    await db.newsItem.createMany({
      data: res.ideas.map((i) => ({ episodeId: ep.id, title: i.title, summary: i.brief, source: i.source, region: "IDEA" })),
    });
  }
  revalidatePath(`/program/${date}`);
  back(date, "#ideas");
}

// Put a found story or idea into the next free segment (1-4).
export async function useItem(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  const item = await db.newsItem.findUniqueOrThrow({ where: { id: String(fd.get("itemId")) } });
  const taken = new Set(ep.topics.map((t) => t.position));
  const free = [1, 2, 3, 4].find((p) => !taken.has(p));
  if (!free) err(date, "All 4 segments are filled. Clear one first.");
  await db.topic.create({
    data: {
      episodeId: ep.id,
      position: free!,
      title: item.title,
      brief: [item.summary, item.why].filter(Boolean).join(" "),
      sourceNote: [item.source, item.url].filter(Boolean).join(" · "),
    },
  });
  revalidatePath(`/program/${date}`);
  back(date, `#seg-${free}`);
}

export async function saveTopic(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  const position = Number(fd.get("position"));
  const title = String(fd.get("title") ?? "").trim();
  if (!title) err(date, "Give the segment a title.");
  const data = {
    title,
    brief: String(fd.get("brief") ?? "").trim() || null,
    sourceNote: String(fd.get("sourceNote") ?? "").trim() || null,
    ...(fd.has("script") ? { script: String(fd.get("script") ?? "").trim() || null } : {}),
    ...(fd.has("status") ? { status: String(fd.get("status")) } : {}),
  };
  await db.topic.upsert({
    where: { episodeId_position: { episodeId: ep.id, position } },
    create: { episodeId: ep.id, position, ...data },
    update: data,
  });
  revalidatePath(`/program/${date}`);
  back(date, `?msg=Saved#seg-${position}`);
}

export async function clearTopic(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  await db.topic.deleteMany({ where: { episodeId: ep.id, position: Number(fd.get("position")) } });
  revalidatePath(`/program/${date}`);
  back(date);
}

export async function writeTopic(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  const position = Number(fd.get("position"));
  const t = ep.topics.find((x) => x.position === position);
  if (!t) err(date, "Save the segment's title first.");
  const res = await writeSegment({
    show: ep.show as ShowCode,
    airDate: date,
    position,
    title: t!.title,
    brief: t!.brief,
    sourceNote: t!.sourceNote,
    otherTitles: ep.topics.filter((x) => x.position !== position).map((x) => x.title),
  });
  if ("error" in res) err(date, res.error);
  else {
    await db.topic.update({
      where: { id: t!.id },
      data: {
        script: `${res.title_am}\n\n${res.script}`,
        facts: res.facts as Prisma.InputJsonValue,
        estMinutes: Math.round(res.estimated_minutes * 10) / 10,
        status: "DRAFTED",
      },
    });
  }
  revalidatePath(`/program/${date}`);
  back(date, `?msg=${encodeURIComponent(`Segment ${position} written. Read it through and mark it ready.`)}#seg-${position}`);
}

export async function saveNotes(fd: FormData) {
  await requireStaff();
  const date = String(fd.get("date"));
  const ep = await episodeFor(date);
  await db.episode.update({ where: { id: ep.id }, data: { notes: String(fd.get("notes") ?? "").trim() || null } });
  back(date, "?msg=Saved");
}
