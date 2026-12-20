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

## Put it online (Supabase + Vercel)

1. **Supabase project.** In your Supabase organization, click *New project*, name it `linkin-jam`, choose a strong
   database password (save it in a password manager), and pick the region closest to Ethiopia (for example
   Frankfurt or another Europe / Middle East region).
2. **Connection strings.** In the project, click *Connect* (top bar). Copy two strings and put your database password
   in place of `[YOUR-PASSWORD]`:
   - *Transaction pooler* (port 6543): this is `DATABASE_URL`. Add `?pgbouncer=true&connection_limit=1` to the end.
   - *Session pooler* (port 5432): this is `DIRECT_URL`.
3. **Vercel.** Sign in at vercel.com with GitHub, click *Add New > Project*, and import `Linkin-Jam-Radio`.
   Before clicking *Deploy*, open *Environment Variables* and add:
   - `DATABASE_URL` and `DIRECT_URL` from step 2
   - `SESSION_SECRET`: any long random text (at least 32 characters)
4. **Deploy.** Vercel builds the app and creates the database tables automatically.
5. **First login.** Open the web address Vercel gives you. The first visit shows a one-time *Set up the admin login*
   page; create your admin account there, then add your 3 colleagues on the *Staff* page.

## Run it on a computer (for development)

Needs Node.js 20 or newer and a Postgres database (a free Supabase project works).

```bash
npm install
cp .env.example .env          # fill in DATABASE_URL, DIRECT_URL and SESSION_SECRET
npx prisma migrate deploy     # creates the tables
npm run build
npm start                     # open http://localhost:3000 and create the admin login
```

To try it with sample data: `npm run seed:demo` (adds 3 partners marked “(demo)”; delete them before real use).

## Company details

Logo and letterhead details are in `public/logo.png` and `lib/company.ts`. Add the company TIN and VAT number there so
they print on invoices.
