"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";

async function open(token: string) {
  const s = await db.adScript.findUnique({ where: { approvalToken: token } });
  // Only a script that was sent and not yet answered can be answered from the link.
  if (!s || s.status !== "SENT") redirect(`/approve/${token}`);
  return s;
}

export async function approve(fd: FormData) {
  const token = String(fd.get("token"));
  const s = await open(token);
  await db.adScript.update({ where: { id: s.id }, data: { status: "APPROVED", feedback: null } });
  redirect(`/approve/${token}`);
}

export async function requestChanges(fd: FormData) {
  const token = String(fd.get("token"));
  const feedback = String(fd.get("feedback") ?? "").trim().slice(0, 2000);
  if (!feedback) redirect(`/approve/${token}?err=1`);
  const s = await open(token);
  await db.adScript.update({ where: { id: s.id }, data: { status: "CHANGES", feedback } });
  redirect(`/approve/${token}`);
}
