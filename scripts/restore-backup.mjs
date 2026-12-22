// Puts a backup file (Team > Backup in the app) into an EMPTY database whose tables already exist.
//   DATABASE_URL="postgresql://..." npx prisma migrate deploy
//   DATABASE_URL="postgresql://..." node scripts/restore-backup.mjs linkin-jam-backup-2026-12-22.jsonl.gz
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { pipeline } from "node:stream";
import { Prisma, PrismaClient } from "@prisma/client";

const file = process.argv[2];
if (!file) throw new Error("Usage: node scripts/restore-backup.mjs <backup file>");

async function* lines() {
  const gunzip = createGunzip();
  let failure = null;
  pipeline(createReadStream(file), gunzip, (e) => (failure = e ?? null));
  for await (const line of createInterface({ input: gunzip, crlfDelay: Infinity })) if (line) yield JSON.parse(line);
  if (failure) throw failure;
}

// First read the whole file, to be sure it is complete before touching the database.
let header = null;
let end = null;
const found = {};
for await (const rec of lines()) {
  if (rec.backup) header = rec;
  else if (rec.end) end = rec;
  else found[rec.table] = (found[rec.table] ?? 0) + 1;
}
if (header?.backup !== "linkin-jam-radio" || header.version !== 1) throw new Error("This is not a Linkin' Jam backup file.");
if (!end) throw new Error("The backup file is cut off. Use another one.");
const tables = Object.keys(end.counts).reverse(); // parents first
for (const t of tables) if ((found[t] ?? 0) !== end.counts[t]) throw new Error(`The backup file is damaged: ${t} is incomplete.`);

const db = new PrismaClient();
const model = (t) => db[t[0].toLowerCase() + t.slice(1)];
for (const t of tables) if ((await model(t).count()) > 0) throw new Error(`The database is not empty (${t} has records). Restore into a new, empty database.`);

for (const t of tables) {
  if (!end.counts[t]) continue;
  const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === t).fields;
  const bytes = fields.filter((f) => f.type === "Bytes").map((f) => f.name);
  const size = bytes.length ? 4 : 500;
  let batch = [];
  const save = async () => {
    if (batch.length) await model(t).createMany({ data: batch });
    batch = [];
  };
  for await (const rec of lines()) {
    if (rec.table !== t) continue;
    for (const b of bytes) if (rec.r[b] !== undefined) rec.r[b] = Buffer.from(rec.r[b], "base64");
    batch.push(rec.r);
    if (batch.length >= size) await save();
  }
  await save();
  console.log(`${t}: ${await model(t).count()} of ${end.counts[t]}`);
}
console.log(`Restored the backup of ${header.at}.`);
await db.$disconnect();
