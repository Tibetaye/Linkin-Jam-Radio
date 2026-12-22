# Linkin’ Jam partner office

The first part of the Mastawosha Multimedia & Promotion app (phase 1 of the plan): partners, contracts, the ad-slot
calendar for the three weekly shows, the airing log, invoices in ETB with 15% VAT, and the partner message queue.

## What it does

- **Partners**: profile, contacts (with WhatsApp / SMS / email preferences), legal and tax details, brand guidance.
- **Contracts**: three pricing models (per spot, package, monthly), shows covered, spots per week, payment terms.
- **Ad calendar**: Tuesday (entertainment and culture), Thursday (general knowledge) and Saturday (news analysis);
  4 breaks per show with up to 3 sixty-second spots each, 36 slots a week. Book by hand or automatically per contract,
  then mark each spot aired or missed.
- **Invoices**: built from the contract and the airing log (missed spots are never billed), numbered INV-YYYY-0001,
  printable on the Linkin’ Jam letterhead with Gregorian and Ethiopian dates, with payments recorded against them.
- **Messages**: airing notices, package-low alerts and invoice notices are created automatically for each contact.
  They stay “pending” until WhatsApp, SMS and email sending are connected (phase 5).
- **Staff**: logins with roles (admin, producer, sales, finance).
- **Program studio**: each Tuesday, Thursday and Saturday show as an episode with 4 segments and its ad breaks
  (taken from the ad calendar) in a printable running order. Saturday searches the agreed news outlets for the
  week's hot stories (about 25% Ethiopian, 25% African, 50% international); Tuesday and Thursday get topic ideas.
  Claude writes each 8 to 9 minute segment in Amharic and lists the facts it used, marking any to check.
- **Ad studio**: a brief per ad (message, offer, contact line, brochure or photos), three 1-minute Amharic script
  options written by Claude (drama or narrated, never inventing prices or claims), a line editor, voices from
  ElevenLabs (your actors' cloned voices with consent, or stock voices), background music by mood, mixing in the
  browser to an MP3 that can't be saved over 60 seconds, and a partner approval link that needs no login.
  Needs `ANTHROPIC_API_KEY` and `ELEVENLABS_API_KEY` in Vercel's environment variables. `AI_MOCK=1` tries it for free.

## Put it online (Vercel with a Neon database)

1. **Import the code.** Sign in at vercel.com with GitHub, click *Add New > Project*, and import `Linkin-Jam-Radio`.
   Under *Environment Variables* add `SESSION_SECRET`: any long random text (at least 32 characters).
   Click *Deploy*. This first build fails because there is no database yet; that is expected.
2. **Add the database.** In the Vercel project, open the *Storage* tab, choose *Neon* (Serverless Postgres),
   pick the Free plan and a region near Ethiopia (for example Frankfurt), and connect it to this project.
   Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for you.
3. **Deploy again.** Open *Deployments*, click the three dots on the latest one and choose *Redeploy*.
   The build creates the database tables automatically.
4. **First login.** Open the web address Vercel gives you. The first visit shows a one-time *Set up the admin login*
   page; create your admin account there, then add your 3 colleagues on the *Staff* page.

Using Supabase instead: put its *Transaction pooler* string (add `?pgbouncer=true&connection_limit=1`) in
`DATABASE_URL` and its *Session pooler* string in `DATABASE_URL_UNPOOLED`.

## Run it on a computer (for development)

Needs Node.js 20 or newer and a Postgres database (a free Neon or Supabase database works).

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL, DATABASE_URL_UNPOOLED and SESSION_SECRET
npx prisma migrate deploy     # creates the tables
npm run build
npm start                     # open http://localhost:3000 and create the admin login
```

To try it with sample data: `npm run seed:demo` (adds 3 partners marked “(demo)”; delete them before real use).

## Backups

*Team > Backup* downloads the whole database, recordings included, as one file (owner and admin only). It leaves out the
login-signing key, so after a restore everyone signs in again with their usual password. To restore, create a new empty
Postgres database and run:

```bash
DATABASE_URL="postgresql://..." npx prisma migrate deploy
DATABASE_URL="postgresql://..." node scripts/restore-backup.mjs linkin-jam-backup-YYYY-MM-DD.jsonl.gz
```

The script checks that the file is complete and refuses a database that already has records. When you add a table to the
schema, add it to `lib/backup.ts` too; the backup stops with an error until you do.

## Company details

Logo and letterhead details are in `public/logo.png` and `lib/company.ts`. Add the company TIN and VAT number there so
they print on invoices.
