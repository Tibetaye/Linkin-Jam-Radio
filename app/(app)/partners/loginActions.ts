"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { hashPassword, requireStaff } from "@/lib/auth";
import { cleanUsername, generatePassword, uniqueUsername } from "@/lib/partnerLogins";

export type LoginResult = { ok: true; username: string; password: string; name: string } | { ok: false; error: string } | null;

// Staff create a login for a partner. The password is shown once, so staff can hand it over.
export async function createPartnerLogin(_prev: LoginResult, fd: FormData): Promise<LoginResult> {
  await requireStaff();
  const partnerId = String(fd.get("partnerId") ?? "");
  const partner = await db.partner.findUnique({ where: { id: partnerId } });
  if (!partner) return { ok: false, error: "Partner not found." };
  const name = String(fd.get("name") ?? "").trim() || partner.name;
  const typed = cleanUsername(String(fd.get("username") ?? ""));
  if (typed && ((await db.partnerUser.findUnique({ where: { username: typed } })) || (await db.staff.findUnique({ where: { email: typed } })))) {
    return { ok: false, error: `The username "${typed}" is already taken. Try another, or leave it empty.` };
  }
  const username = typed || (await uniqueUsername(partner.name));
  const password = generatePassword();
  await db.partnerUser.create({
    data: { partnerId, name, username, passwordHash: hashPassword(password), mustChangePassword: true },
  });
  revalidatePath(`/partners/${partnerId}`);
  revalidatePath("/partner-logins");
  return { ok: true, username, password, name };
}

export async function resetPartnerPassword(_prev: LoginResult, fd: FormData): Promise<LoginResult> {
  await requireStaff();
  const id = String(fd.get("id") ?? "");
  const user = await db.partnerUser.findUnique({ where: { id } });
  if (!user) return { ok: false, error: "Login not found." };
  const password = generatePassword();
  await db.partnerUser.update({ where: { id }, data: { passwordHash: hashPassword(password), mustChangePassword: true, active: true } });
  revalidatePath(`/partners/${user.partnerId}`);
  revalidatePath("/partner-logins");
  return { ok: true, username: user.username, password, name: user.name };
}

export async function togglePartnerLogin(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id") ?? "");
  const user = await db.partnerUser.findUnique({ where: { id } });
  if (!user) return;
  await db.partnerUser.update({ where: { id }, data: { active: !user.active } });
  revalidatePath(`/partners/${user.partnerId}`);
  revalidatePath("/partner-logins");
}

export async function deletePartnerLogin(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id") ?? "");
  const user = await db.partnerUser.delete({ where: { id } }).catch(() => null);
  if (user) revalidatePath(`/partners/${user.partnerId}`);
}
