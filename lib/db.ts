import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Each Vercel function instance opens its own connections, and the database allows only a few
// at a time. Keep each instance to a small pool so many instances don't use them all up.
// Prisma Postgres also offers a pooled address (DATABASE_URL_POOLED), which shares a large pool
// between all instances; use it when it's there. Migrations keep using the direct DATABASE_URL.
function datasourceUrl(): string | undefined {
  const pooled = process.env.DATABASE_URL_POOLED;
  const url = pooled || process.env.DATABASE_URL;
  if (!url || !/^postgres(ql)?:\/\//.test(url) || /[?&]connection_limit=/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${pooled ? "pgbouncer=true&" : ""}connection_limit=1&pool_timeout=20`;
}

export const db = globalForPrisma.prisma ?? new PrismaClient({ datasourceUrl: datasourceUrl() });

globalForPrisma.prisma = db;
