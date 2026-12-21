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
execSync("npx prisma migrate deploy", { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
