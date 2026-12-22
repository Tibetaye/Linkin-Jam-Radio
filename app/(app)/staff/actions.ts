"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, hashPassword, requireStaff, verifyPassword } from "@/lib/auth";
import { generatePassword } from "@/lib/partnerLogins";
import { canManageTeam, ROLES, type Role } from "./roles";

export type TeamResult = { ok: true; login: string; password: string; name: string } | { ok: false; error: string } | null;

const cleanLogin = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "");

// The owner or an admin adds a person. The first password is made here, shown once,
// and the person chooses their own the first time they sign in.
export async function addTeamMember(_prev: TeamResult, fd: FormData): Promise<TeamResult> {
  const me = await requireStaff();
  if (!canManageTeam(me.role)) return { ok: false, error: "Only the owner or an admin can add people." };
  const name = String(fd.get("name") ?? "").trim();
  const login = cleanLogin(String(fd.get("login") ?? ""));
  const role = String(fd.get("role") ?? "") as Role;
  if (!name) return { ok: false, error: "Type the person's name." };
  if (!/^[a-z0-9._@+-]{3,60}$/.test(login)) return { ok: false, error: "The login must be an email or a username of 3 or more letters or numbers, no spaces." };
  if (!ROLES.some((r) => r.key === role)) return { ok: false, error: "Choose a role." };
  if ((await db.staff.findUnique({ where: { email: login } })) || (await db.partnerUser.findUnique({ where: { username: login } }))) {
    return { ok: false, error: `The login "${login}" is already used. Choose another.` };
  }
  const password = generatePassword();
  await db.staff.create({ data: { name, email: login, role, passwordHash: hashPassword(password), mustChangePassword: true } });
  revalidatePath("/staff");
  return { ok: true, login, password, name };
}

export async function resetTeamPassword(_prev: TeamResult, fd: FormData): Promise<TeamResult> {
  const me = await requireStaff();
  if (!canManageTeam(me.role)) return { ok: false, error: "Only the owner or an admin can do this." };
  const person = await db.staff.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!person) return { ok: false, error: "Not found." };
  const password = generatePassword();
  await db.staff.update({ where: { id: person.id }, data: { passwordHash: hashPassword(password), mustChangePassword: true } });
  revalidatePath("/staff");
  return { ok: true, login: person.email, password, name: person.name };
}

export async function changeRole(fd: FormData) {
  const me = await requireStaff();
  if (!canManageTeam(me.role)) redirect("/staff?err=Only+the+owner+or+an+admin+can+change+roles");
  const person = await db.staff.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  const role = String(fd.get("role") ?? "");
  if (!person || !ROLES.some((r) => r.key === role)) redirect("/staff");
  if (!canManageTeam(role) && (await managers()) <= 1 && canManageTeam(person.role)) redirect("/staff?err=Keep+at+least+one+owner+or+admin");
  await db.staff.update({ where: { id: person.id }, data: { role } });
  redirect("/staff?ok=Role+changed");
}

export async function removeTeamMember(fd: FormData) {
  const me = await requireStaff();
  if (!canManageTeam(me.role)) redirect("/staff?err=Only+the+owner+or+an+admin+can+remove+people");
  const person = await db.staff.findUnique({ where: { id: String(fd.get("id") ?? "") } });
  if (!person) redirect("/staff");
  if (person.id === me.id) redirect("/staff?err=You+cannot+remove+yourself");
  if (canManageTeam(person.role) && (await managers()) <= 1) redirect("/staff?err=Keep+at+least+one+owner+or+admin");
  await db.staff.delete({ where: { id: person.id } });
  redirect(`/staff?ok=${encodeURIComponent(`${person.name} removed`)}`);
}

async function managers() {
  return db.staff.count({ where: { role: { in: ["OWNER", "ADMIN"] } } });
}

export async function changeMyPassword(fd: FormData) {
  const me = await requireStaff();
  const back = String(fd.get("back") ?? "/staff");
  const to = back === "/password" ? "/password" : "/staff";
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const again = String(fd.get("again") ?? "");
  if (!verifyPassword(current, me.passwordHash)) redirect(`${to}?err=current#me`);
  if (next.length < 8) redirect(`${to}?err=short#me`);
  if (next !== again) redirect(`${to}?err=match#me`);
  if (next === current) redirect(`${to}?err=same#me`);
  const updated = await db.staff.update({ where: { id: me.id }, data: { passwordHash: hashPassword(next), mustChangePassword: false } });
  await createSession(updated); // stay signed in here; other devices are signed out
  redirect(to === "/password" ? "/" : "/staff?ok=Password+changed#me");
}
