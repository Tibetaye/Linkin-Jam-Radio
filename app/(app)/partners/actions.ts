"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";

function str(fd: FormData, key: string) {
  const v = String(fd.get(key) ?? "").trim();
  return v === "" ? null : v;
}

function partnerData(fd: FormData) {
  return {
    name: str(fd, "name") ?? "Unnamed partner",
    nameAm: str(fd, "nameAm"),
    sector: str(fd, "sector"),
    address: str(fd, "address"),
    website: str(fd, "website"),
    preferredLang: str(fd, "preferredLang") ?? "am",
    tin: str(fd, "tin"),
    vatNumber: str(fd, "vatNumber"),
    tradeLicense: str(fd, "tradeLicense"),
    tradeLicenseExpiry: str(fd, "tradeLicenseExpiry"),
    pronunciation: str(fd, "pronunciation"),
    approvedClaims: str(fd, "approvedClaims"),
    wordsToAvoid: str(fd, "wordsToAvoid"),
    notes: str(fd, "notes"),
  };
}

export async function createPartner(fd: FormData) {
  await requireStaff();
  const p = await db.partner.create({ data: partnerData(fd) });
  redirect(`/partners/${p.id}`);
}

export async function updatePartner(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  await db.partner.update({ where: { id }, data: partnerData(fd) });
  revalidatePath(`/partners/${id}`);
  redirect(`/partners/${id}?saved=1`);
}

export async function deletePartner(fd: FormData) {
  await requireStaff();
  await db.partner.delete({ where: { id: String(fd.get("id")) } });
  redirect("/partners");
}

export async function addContact(fd: FormData) {
  await requireStaff();
  const partnerId = String(fd.get("partnerId"));
  const channels = ["whatsapp", "sms", "email"].filter((c) => fd.get(`ch_${c}`) === "on");
  await db.contact.create({
    data: {
      partnerId,
      name: str(fd, "name") ?? "Contact",
      role: str(fd, "role"),
      phone: str(fd, "phone"),
      whatsapp: str(fd, "whatsapp"),
      email: str(fd, "email"),
      channels: channels.join(",") || "email",
      receivesInvoices: fd.get("receivesInvoices") === "on",
      receivesAirings: fd.get("receivesAirings") === "on",
    },
  });
  revalidatePath(`/partners/${partnerId}`);
  redirect(`/partners/${partnerId}#contacts`);
}

export async function deleteContact(fd: FormData) {
  await requireStaff();
  const c = await db.contact.delete({ where: { id: String(fd.get("id")) } });
  revalidatePath(`/partners/${c.partnerId}`);
  redirect(`/partners/${c.partnerId}#contacts`);
}
