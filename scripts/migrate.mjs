// Runs database migrations on deploy. Uses the direct (unpooled) connection when the
// hosting database provides one: Neon sets DATABASE_URL_UNPOOLED, Vercel/Supabase Postgres
// set POSTGRES_URL_NON_POOLING. Prisma Postgres's DATABASE_URL is already direct.
import { execSync } from "node:child_process";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
if (!url) {
  console.error(
    "\nNo database is connected yet. In Vercel open the project → Storage → add a Postgres database " +
      "(Prisma Postgres or Neon) and connect it, then redeploy.\n",
  );
  process.exit(1);
}
// Hosted Postgres (Prisma Postgres, poolers) can refuse the migration lock, so skip it:
// only one deploy runs at a time on Vercel anyway.
const env = { ...process.env, DATABASE_URL: url, PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK: "1" };
console.log(`Migrating database at ${new URL(url.replace(/^prisma\+/, "")).host}`);
for (let attempt = 1; ; attempt++) {
  try {
    execSync("npx prisma migrate deploy", { stdio: "inherit", env });
    break;
  } catch (e) {
    if (attempt >= 3) throw e;
    console.log(`Migration attempt ${attempt} failed, retrying in 5 seconds…`);
    await new Promise((r) => setTimeout(r, 5000));
  }
}
