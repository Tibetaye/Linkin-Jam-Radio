import "server-only";
import { Prisma } from "@prisma/client";
import { createGzip } from "node:zlib";
import { Readable } from "node:stream";
import { db } from "./db";

// A full copy of the database as one compressed file: one JSON record per line, then a closing line with the
// counts, so a cut-off download is noticed. scripts/restore-backup.mjs puts it back into an empty database.
// Records that belong to another record come before it, so a parent added during the backup can't be missing.
const TABLES = [
  "LineAudio", "LineTake", "SoundClip", "AdAudio", "AdScript", "BriefFile", "AdBrief",
  "InvoiceLine", "Payment", "Booking", "Invoice", "Contract", "Contact", "Message", "PartnerUser", "Partner",
  "Topic", "NewsItem", "Episode", "Voice", "MusicTrack", "Letter", "Staff",
];
// AppSetting holds the key that signs logins and short-lived counters. The app makes new ones, so they stay out.
const LEFT_OUT = ["AppSetting"];

const LAST_BACKUP = "lastBackup";
type Row = { id: string } & Record<string, unknown>;
type Reader = { findMany(args: object): Promise<Row[]> };

async function* records(): AsyncGenerator<string> {
  const unknown = Prisma.dmmf.datamodel.models.map((m) => m.name).filter((n) => !TABLES.includes(n) && !LEFT_OUT.includes(n));
  if (unknown.length) throw new Error(`Add these tables to lib/backup.ts: ${unknown.join(", ")}`);
  yield JSON.stringify({ backup: "linkin-jam-radio", version: 1, at: new Date().toISOString() }) + "\n";
  const counts: Record<string, number> = {};
  for (const table of TABLES) {
    const reader = (db as unknown as Record<string, Reader>)[table[0].toLowerCase() + table.slice(1)];
    const hasFiles = Prisma.dmmf.datamodel.models.find((m) => m.name === table)!.fields.some((f) => f.type === "Bytes");
    const take = hasFiles ? 4 : 500;
    counts[table] = 0;
    for (let after = ""; ; ) {
      const rows = await reader.findMany({ where: { id: { gt: after } }, orderBy: { id: "asc" }, take });
      for (const row of rows) {
        const r = Object.fromEntries(
          Object.entries(row).filter(([, v]) => v !== null).map(([k, v]) => [k, v instanceof Uint8Array ? Buffer.from(v).toString("base64") : v]),
        );
        yield JSON.stringify({ table, r }) + "\n";
      }
      counts[table] += rows.length;
      if (rows.length < take) break;
      after = rows[rows.length - 1].id;
    }
  }
  yield JSON.stringify({ end: true, counts }) + "\n";
  const value = new Date().toISOString();
  await db.appSetting.upsert({ where: { key: LAST_BACKUP }, create: { key: LAST_BACKUP, value }, update: { value } });
}

export function backupStream(): ReadableStream<Uint8Array> {
  const source = Readable.from(records());
  const gzip = createGzip();
  source.on("error", (e) => {
    console.error("backup failed", e);
    gzip.destroy(e);
  });
  return Readable.toWeb(source.pipe(gzip)) as ReadableStream<Uint8Array>;
}

export async function lastBackupAt(): Promise<Date | null> {
  const row = await db.appSetting.findUnique({ where: { key: LAST_BACKUP } });
  return row ? new Date(row.value) : null;
}
