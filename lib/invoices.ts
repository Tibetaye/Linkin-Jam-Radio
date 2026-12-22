import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { addDays, todayIso, formatGregorian } from "./dates";
import { VAT_RATE, vatOf } from "./money";
import { SHOWS, type ShowCode } from "./shows";
import { PRICING_LABELS } from "./contracts";

// Counts inside the caller's transaction: each server instance has one database connection, so a
// second query outside it would wait for that same transaction until it times out.
async function nextInvoiceNumber(tx: Prisma.TransactionClient, year: string) {
  const count = await tx.invoice.count({ where: { number: { startsWith: `INV-${year}-` } } });
  return `INV-${year}-${String(count + 1).padStart(4, "0")}`;
}

type Line = { description: string; quantity: number; unitPrice: number; amount: number };

// Builds an invoice for one contract and period from the contract terms and the airing log.
// Per spot: every aired, not yet invoiced spot in the period. Package: the package price, once.
// Monthly: the monthly fee for the period.
export async function generateInvoice(
  contractId: string,
  periodStart: string,
  periodEnd: string,
  part: { k: number; n: number } = { k: 0, n: 1 }, // package installment k of n (0-based)
) {
  const contract = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  const lines: Line[] = [];
  let bookingIds: string[] = [];

  if (contract.pricingModel === "PER_SPOT") {
    const aired = await db.booking.findMany({
      where: {
        contractId,
        status: "AIRED",
        invoiceId: null,
        airDate: { gte: periodStart, lte: periodEnd },
      },
      orderBy: { airDate: "asc" },
    });
    if (aired.length === 0) {
      return { error: "No aired, uninvoiced spots in this period." } as const;
    }
    const byShow = new Map<string, number>();
    for (const b of aired) byShow.set(b.show, (byShow.get(b.show) ?? 0) + 1);
    for (const [show, qty] of byShow) {
      lines.push({
        description: `60-second spots aired on ${SHOWS[show as ShowCode].name}, ${formatGregorian(periodStart)} to ${formatGregorian(periodEnd)}`,
        quantity: qty,
        unitPrice: contract.ratePerSpot,
        amount: qty * contract.ratePerSpot,
      });
    }
    bookingIds = aired.map((b) => b.id);
  } else if (contract.pricingModel === "PACKAGE") {
    const existing = await db.invoice.count({ where: { contractId, kind: "PACKAGE" } });
    if (existing >= part.n) return { error: "This package has already been invoiced." } as const;
    const k = Math.max(part.k, existing);
    const share = Math.round(contract.packagePrice / part.n);
    const amount = k === part.n - 1 ? contract.packagePrice - share * (part.n - 1) : share;
    lines.push({
      description:
        `Advertising package: ${contract.packageSpots} spots of 60 seconds (${contract.title})` +
        (part.n > 1 ? `, installment ${k + 1} of ${part.n}` : ""),
      quantity: 1,
      unitPrice: amount,
      amount,
    });
  } else {
    lines.push({
      description: `Monthly advertising fee, ${formatGregorian(periodStart)} to ${formatGregorian(periodEnd)} (${contract.spotsPerWeek} spots per week)`,
      quantity: 1,
      unitPrice: contract.monthlyFee,
      amount: contract.monthlyFee,
    });
  }

  // Ad production is charged once, on the contract's first invoice.
  if (contract.productionFee > 0 && (await db.invoice.count({ where: { contractId } })) === 0) {
    lines.push({
      description: "Ad production (script, voices, music and mixing of the 60-second spot)",
      quantity: 1,
      unitPrice: contract.productionFee,
      amount: contract.productionFee,
    });
  }

  let subtotal = lines.reduce((s, l) => s + l.amount, 0);
  let vat = vatOf(subtotal);
  if (contract.pricesIncludeVat) {
    // Prices were quoted with VAT included: split out the VAT so the invoice total equals the quoted price.
    const gross = subtotal;
    subtotal = Math.round(gross / (1 + VAT_RATE));
    vat = gross - subtotal;
    let left = subtotal;
    lines.forEach((l, i) => {
      const net = i === lines.length - 1 ? left : Math.round(l.amount / (1 + VAT_RATE));
      left -= net;
      l.amount = net;
      l.unitPrice = l.quantity ? Math.round(net / l.quantity) : net;
    });
  }
  const issueDate = todayIso();
  const invoice = await db.$transaction(async (tx) => {
    const number = await nextInvoiceNumber(tx, issueDate.slice(0, 4));
    const inv = await tx.invoice.create({
      data: {
        number,
        partnerId: contract.partnerId,
        contractId,
        kind: contract.pricingModel,
        issueDate,
        dueDate: addDays(issueDate, contract.paymentTermsDays),
        periodStart,
        periodEnd,
        subtotal,
        vat,
        total: subtotal + vat,
        lines: { create: lines },
      },
    });
    if (bookingIds.length) {
      await tx.booking.updateMany({ where: { id: { in: bookingIds } }, data: { invoiceId: inv.id } });
    }
    return inv;
  });
  return { invoice } as const;
}

export function invoiceState(
  inv: { status: string; dueDate: string; total: number },
  paid: number,
  today = todayIso(),
) {
  if (paid >= inv.total) return "PAID";
  if (inv.status === "DRAFT") return "DRAFT";
  if (inv.dueDate < today) return "OVERDUE";
  return paid > 0 ? "PART PAID" : "SENT";
}

export { PRICING_LABELS };
