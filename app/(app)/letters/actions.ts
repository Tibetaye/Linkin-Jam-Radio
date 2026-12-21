"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { todayIso } from "@/lib/dates";

function letterData(fd: FormData) {
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  return {
    to: v("to") || "—",
    date: v("date") || todayIso(),
    subject: v("subject"),
    body: v("body"),
    closing: v("closing") || "ከአክብሮት ጋር",
    signer: v("signer") || "Linkin’ Jam Radio Program",
  };
}

export async function createLetter(fd: FormData) {
  await requireStaff();
  const l = await db.letter.create({ data: letterData(fd) });
  redirect(`/letters/${l.id}`);
}

export async function updateLetter(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  await db.letter.update({ where: { id }, data: letterData(fd) });
  revalidatePath(`/letters/${id}`);
  redirect(`/letters/${id}`);
}

export async function deleteLetter(fd: FormData) {
  await requireStaff();
  await db.letter.delete({ where: { id: String(fd.get("id")) } }).catch(() => null);
  redirect("/letters");
}
