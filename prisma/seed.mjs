// Creates the first admin login. Run with: npm run seed
// Add --demo to also create 3 sample partners with contracts and bookings for trying the app.
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const db = new PrismaClient();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

const email = (process.env.ADMIN_EMAIL || "admin@mastawosha.et").toLowerCase();
const password = process.env.ADMIN_PASSWORD || randomBytes(6).toString("base64url");

const existing = await db.staff.findUnique({ where: { email } });
if (existing) {
  console.log(`Admin ${email} already exists; leaving it unchanged.`);
} else {
  await db.staff.create({ data: { name: "Admin", email, role: "ADMIN", passwordHash: hashPassword(password) } });
  console.log(`Created admin login\n  email:    ${email}\n  password: ${password}\nChange it on the Staff page after signing in.`);
}

if (process.argv.includes("--demo")) {
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const add = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const demo = [
    {
      name: "Hawassa Coffee Roasters (demo)", nameAm: "ሀዋሳ ቡና (ማሳያ)", sector: "Food and drink",
      contact: { name: "Selam T.", role: "Marketing", phone: "+251 900 000 001", channels: "whatsapp,email", email: "selam@example.com" },
      contract: { title: "Per-spot campaign", pricingModel: "PER_SPOT", ratePerSpot: 150000, spotsPerWeek: 3, shows: "SAT,TUE,THU" },
    },
    {
      name: "Sidama Pharmacy (demo)", nameAm: "ሲዳማ ፋርማሲ (ማሳያ)", sector: "Health",
      contact: { name: "Dawit K.", role: "Owner", phone: "+251 900 000 002", channels: "whatsapp,sms" },
      contract: { title: "40-spot package", pricingModel: "PACKAGE", packageSpots: 40, packagePrice: 5000000, spotsPerWeek: 4, shows: "THU,SAT" },
    },
    {
      name: "Lake Side Hotel (demo)", nameAm: "ሐይቅ ዳር ሆቴል (ማሳያ)", sector: "Hospitality",
      contact: { name: "Hana M.", role: "Sales manager", phone: "+251 900 000 003", channels: "email", email: "hana@example.com" },
      contract: { title: "Monthly sponsorship", pricingModel: "MONTHLY", monthlyFee: 3000000, spotsPerWeek: 6, shows: "TUE,SAT" },
    },
  ];
  for (const d of demo) {
    if (await db.partner.findFirst({ where: { name: d.name } })) continue;
    const p = await db.partner.create({
      data: { name: d.name, nameAm: d.nameAm, sector: d.sector, contacts: { create: d.contact } },
    });
    await db.contract.create({
      data: { partnerId: p.id, startDate: add(today, -30), endDate: add(today, 20), paymentTermsDays: 15, ...d.contract },
    });
  }
  for (const v of [
    { name: "Test voice, female (demo)", elevenVoiceId: "demo-female", gender: "female" },
    { name: "Test voice, male (demo)", elevenVoiceId: "demo-male", gender: "male" },
  ]) {
    if (!(await db.voice.findFirst({ where: { name: v.name } }))) await db.voice.create({ data: { ...v, kind: "STOCK" } });
  }
  console.log("Demo partners added. Use 'Book spots automatically' on each contract to fill the calendar.");
}

await db.$disconnect();
