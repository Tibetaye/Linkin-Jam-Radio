import "server-only";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";

const COOKIE = "session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

let cachedSecret: string | null = null;

// Uses SESSION_SECRET if it is set; otherwise the app makes a random key once and keeps it in the database.
async function secret(): Promise<string> {
  const env = process.env.SESSION_SECRET;
  if (env && env.length >= 16) return env;
  if (cachedSecret) return cachedSecret;
  const fresh = randomBytes(32).toString("hex");
  await db.appSetting.upsert({ where: { key: "sessionSecret" }, create: { key: "sessionSecret", value: fresh }, update: {} });
  const row = await db.appSetting.findUniqueOrThrow({ where: { key: "sessionSecret" } });
  cachedSecret = row.value;
  return cachedSecret;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return expected.length === candidate.length && timingSafeEqual(candidate, expected);
}

async function sign(value: string): Promise<string> {
  return createHmac("sha256", await secret()).update(value).digest("hex");
}

// The signature covers the password too, so changing or resetting a password signs out every device
// that used the old one.
const sessionText = (kind: "staff" | "partner", id: string, expires: string | number, passwordHash: string) => `${kind}:${id}.${expires}.${passwordHash}`;

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function createSession(staff: { id: string; passwordHash: string }) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const signature = await sign(sessionText("staff", staff.id, expires, staff.passwordHash));
  (await cookies()).set(COOKIE, `${staff.id}.${expires}.${signature}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function currentStaff() {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [staffId, expires, signature] = parts;
  if (!(Number(expires) > Date.now() / 1000)) return null;
  const staff = await db.staff.findUnique({ where: { id: staffId } });
  if (!staff || !sameText(signature, await sign(sessionText("staff", staff.id, expires, staff.passwordHash)))) return null;
  return staff;
}

export async function requireStaff() {
  const staff = await currentStaff();
  if (!staff) redirect("/login");
  return staff;
}

// ----- Partner accounts (a separate cookie, so a partner can never reach staff pages) -----

const PARTNER_COOKIE = "psession";

export async function createPartnerSession(user: { id: string; passwordHash: string }) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const signature = await sign(sessionText("partner", user.id, expires, user.passwordHash));
  (await cookies()).set(PARTNER_COOKIE, `${user.id}.${expires}.${signature}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function destroyPartnerSession() {
  (await cookies()).delete(PARTNER_COOKIE);
}

export async function currentPartnerUser() {
  const raw = (await cookies()).get(PARTNER_COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, signature] = parts;
  if (!(Number(expires) > Date.now() / 1000)) return null;
  const user = await db.partnerUser.findUnique({ where: { id: userId }, include: { partner: true } });
  if (!user?.active || !sameText(signature, await sign(sessionText("partner", user.id, expires, user.passwordHash)))) return null;
  return user;
}

export async function requirePartner() {
  const user = await currentPartnerUser();
  if (!user) redirect("/login");
  return user;
}

// For portal pages: a partner who still has the password staff gave them must choose their own first.
export async function requirePartnerReady() {
  const user = await requirePartner();
  if (user.mustChangePassword) redirect("/portal/password");
  return user;
}

// Passwords staff hand out (like "k7mp-3xqa-9tre") are often copied from WhatsApp with a space,
// a capital letter or a long dash added by the phone. Accept those small changes for the given password only.
export function partnerPasswordMatches(user: { passwordHash: string; mustChangePassword: boolean }, typed: string): boolean {
  if (verifyPassword(typed, user.passwordHash)) return true;
  if (!user.mustChangePassword) return false;
  const cleaned = typed.trim().toLowerCase().replace(/[\u2010-\u2015\u2212\s]/g, (c) => (/\s/.test(c) ? "" : "-"));
  return cleaned !== typed && verifyPassword(cleaned, user.passwordHash);
}
