import "server-only";
import { randomInt } from "node:crypto";
import { db } from "./db";

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no 0/o, 1/l/i, so it is easy to read out on the phone

// A password that is easy to say or type, like "k7mp-3xqa-9tre".
export function generatePassword(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${group()}-${group()}-${group()}`;
}

export function cleanUsername(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20);
}

// The partner's name in lower case letters, plus a number if that is already taken.
export async function uniqueUsername(wanted: string): Promise<string> {
  const base = cleanUsername(wanted) || "partner";
  for (let n = 0; n < 1000; n++) {
    const candidate = n === 0 ? base : `${base}${n + 1}`;
    if (!(await db.partnerUser.findUnique({ where: { username: candidate } })) && !(await db.staff.findUnique({ where: { email: candidate } }))) return candidate;
  }
  return `${base}${randomInt(10000, 99999)}`;
}
