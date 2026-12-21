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

export async function createSession(staffId: string) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  const payload = `${staffId}.${expires}`;
  (await cookies()).set(COOKIE, `${payload}.${await sign(payload)}`, {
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
  const expected = await sign(`${staffId}.${expires}`);
  if (
    signature.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  ) {
    return null;
  }
  if (Number(expires) < Date.now() / 1000) return null;
  return db.staff.findUnique({ where: { id: staffId } });
}

export async function requireStaff() {
  const staff = await currentStaff();
  if (!staff) redirect("/login");
  return staff;
}
