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

## Run it on a computer

Needs Node.js 20 or newer.

```bash
npm install
cp .env.example .env          # then set SESSION_SECRET to a long random string
npm run db:setup              # creates the database and prints the first admin login
npm run build
npm start                     # open http://localhost:3000
```

To try it with sample data: `npm run seed:demo` (adds 3 partners marked “(demo)”; delete them before real use).

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` before `npm run db:setup` to choose the first login yourself.

## Company details

Logo and letterhead details are in `public/logo.png` and `lib/company.ts`. Add the company TIN and VAT number there so
they print on invoices.

## Notes for hosting

The database is SQLite (one file, `prisma/dev.db`), which suits running on one office computer or server. For cloud
hosting, switch `provider` in `prisma/schema.prisma` to `postgresql` and point `DATABASE_URL` at the database.
