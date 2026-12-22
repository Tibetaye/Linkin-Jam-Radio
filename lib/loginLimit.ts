import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { db } from "./db";

// Slows down password guessing. Wrong passwords are counted for 15 minutes, per login from one internet
// address (so a stranger can't easily lock a real person out) and, with a higher limit, per login from anywhere.
// Counts live in AppSetting, because each server instance has its own memory.
const WINDOW_MS = 15 * 60_000;
const LIMITS = { address: 8, anywhere: 60 };
const PREFIX = "loginFail:";

type Count = { n: number; since: number };

async function keys(login: string) {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "";
  const hash = (s: string) => PREFIX + createHash("sha256").update(s).digest("hex").slice(0, 32);
  return { address: hash(`${login}|${ip}`), anywhere: hash(login) };
}

function read(value: string | undefined): Count {
  const c = value ? (JSON.parse(value) as Count) : null;
  return c && Date.now() - c.since < WINDOW_MS ? c : { n: 0, since: Date.now() };
}

export async function tooManyTries(login: string): Promise<boolean> {
  const k = await keys(login);
  const rows = await db.appSetting.findMany({ where: { key: { in: [k.address, k.anywhere] } } });
  const count = (key: string) => read(rows.find((r) => r.key === key)?.value).n;
  return count(k.address) >= LIMITS.address || count(k.anywhere) >= LIMITS.anywhere;
}

export async function recordFailure(login: string) {
  const k = await keys(login);
  for (const key of [k.address, k.anywhere]) {
    const c = read((await db.appSetting.findUnique({ where: { key } }))?.value);
    const value = JSON.stringify({ n: c.n + 1, since: c.since });
    await db.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}

// After a correct password: forget this person's count, and any counts that are out of date.
export async function clearFailures(login: string) {
  const k = await keys(login);
  const rows = await db.appSetting.findMany({ where: { key: { startsWith: PREFIX } } });
  const old = rows.filter((r) => r.key === k.address || r.key === k.anywhere || read(r.value).n === 0).map((r) => r.key);
  if (old.length) await db.appSetting.deleteMany({ where: { key: { in: old } } });
}
