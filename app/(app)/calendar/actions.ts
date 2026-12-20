"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { bookSlot, markAired } from "@/lib/booking";

function back(week: string, error?: string) {
  revalidatePath("/calendar");
  redirect(`/calendar?week=${week}${error ? `&error=${encodeURIComponent(error)}` : ""}`);
}

export async function bookAction(formData: FormData) {
  await requireStaff();
  const week = String(formData.get("week"));
  const res = await bookSlot({
    contractId: String(formData.get("contractId")),
    airDate: String(formData.get("airDate")),
    breakNo: Number(formData.get("breakNo")),
    position: Number(formData.get("position")),
    adTitle: String(formData.get("adTitle") ?? "").trim(),
  });
  back(week, "error" in res ? res.error : undefined);
}

export async function airedAction(formData: FormData) {
  await requireStaff();
  await markAired(String(formData.get("id")), String(formData.get("airedTime") ?? "").trim());
  back(String(formData.get("week")));
}

export async function missedAction(formData: FormData) {
  await requireStaff();
  await db.booking.update({ where: { id: String(formData.get("id")) }, data: { status: "MISSED" } });
  back(String(formData.get("week")));
}

export async function resetAction(formData: FormData) {
  await requireStaff();
  const b = await db.booking.findUniqueOrThrow({ where: { id: String(formData.get("id")) } });
  if (b.invoiceId) return back(String(formData.get("week")), "This spot is already on an invoice.");
  await db.booking.update({ where: { id: b.id }, data: { status: "BOOKED", airedTime: null } });
  back(String(formData.get("week")));
}

export async function removeAction(formData: FormData) {
  await requireStaff();
  const b = await db.booking.findUniqueOrThrow({ where: { id: String(formData.get("id")) } });
  if (b.invoiceId) return back(String(formData.get("week")), "This spot is already on an invoice.");
  await db.booking.delete({ where: { id: b.id } });
  back(String(formData.get("week")));
}
