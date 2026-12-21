import { db } from "./db";
import { addDays, daysBetween, todayIso } from "./dates";
import { generateInvoice } from "./invoices";
import { packageByCode } from "./packages";

// Invoices are created automatically from each contract, so staff never have to remember them.
// - Package: the first installment as soon as the contract exists; later installments on their date.
// - Monthly: one invoice per month of the contract, on the first day of that month.
// - Per spot: at the end of each month (or when the contract ends), for the spots that aired.
// New invoices are drafts: staff check them and press "Mark as sent" before the partner sees them.

function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

function monthEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function installmentCount(c: { sponsorPackage: string | null }): number {
  return packageByCode(c.sponsorPackage)?.installments ?? 1;
}

// The date each package installment falls due: evenly spread over the contract.
export function installmentDates(c: { startDate: string; endDate: string; sponsorPackage: string | null }) {
  const n = installmentCount(c);
  const span = Math.max(0, daysBetween(c.startDate, c.endDate));
  return Array.from({ length: n }, (_, k) => addDays(c.startDate, Math.floor((k * span) / n)));
}

export async function autoInvoiceContract(contractId: string, today = todayIso()): Promise<number> {
  const c = await db.contract.findUnique({
    where: { id: contractId },
    include: { invoices: { select: { kind: true, periodStart: true } } },
  });
  if (!c) return 0;
  let made = 0;

  if (c.pricingModel === "PACKAGE") {
    if (c.packagePrice <= 0) return 0;
    const dates = installmentDates(c);
    const n = dates.length;
    const done = c.invoices.filter((i) => i.kind === "PACKAGE").length;
    for (let k = done; k < n; k++) {
      // The first installment is billed right away, even for a contract that starts later.
      if (k > 0 && dates[k] > today) break;
      const end = k < n - 1 ? addDays(dates[k + 1], -1) : c.endDate;
      const res = await generateInvoice(c.id, dates[k], end, { k, n });
      if ("error" in res) break;
      made++;
    }
  } else if (c.pricingModel === "MONTHLY") {
    if (c.monthlyFee <= 0) return 0;
    const billed = new Set(c.invoices.map((i) => i.periodStart));
    // Bill the first month at once, then each month when it begins.
    for (let i = 0; i < 120; i++) {
      const start = addMonths(c.startDate, i);
      if (start > c.endDate) break;
      if (i > 0 && start > today) break;
      if (billed.has(start)) continue;
      const next = addMonths(c.startDate, i + 1);
      const end = addDays(next, -1) < c.endDate ? addDays(next, -1) : c.endDate;
      const res = await generateInvoice(c.id, start, end);
      if (!("error" in res)) made++;
    }
  } else if (c.pricingModel === "PER_SPOT") {
    // Spots are billed once their month is over, or once the contract has ended.
    const firstOfMonth = today.slice(0, 8) + "01";
    const cutoff = c.endDate < today ? c.endDate : addDays(firstOfMonth, -1);
    const aired = await db.booking.findMany({
      where: { contractId: c.id, status: "AIRED", invoiceId: null, airDate: { lte: cutoff } },
      select: { airDate: true },
    });
    const months = [...new Set(aired.map((b) => b.airDate.slice(0, 7)))].sort();
    for (const m of months) {
      const start = `${m}-01` < c.startDate ? c.startDate : `${m}-01`;
      const end = monthEnd(`${m}-01`) < cutoff ? monthEnd(`${m}-01`) : cutoff;
      const res = await generateInvoice(c.id, start, end);
      if (!("error" in res)) made++;
    }
  }
  return made;
}

// Runs over every contract. Called when staff open Home or Invoices; at most once a minute.
export async function runAutoInvoicing(): Promise<number> {
  const now = Date.now();
  const last = await db.appSetting.findUnique({ where: { key: "autoInvoiceRun" } });
  if (last && now - Number(last.value) < 60_000) return 0;
  await db.appSetting.upsert({
    where: { key: "autoInvoiceRun" },
    create: { key: "autoInvoiceRun", value: String(now) },
    update: { value: String(now) },
  });
  const contracts = await db.contract.findMany({ select: { id: true } });
  let made = 0;
  for (const c of contracts) {
    try {
      made += await autoInvoiceContract(c.id);
    } catch (e) {
      console.error("auto invoice failed for", c.id, e);
    }
  }
  return made;
}
