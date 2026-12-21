import type { Contract, Booking } from "@prisma/client";
import { daysBetween, todayIso } from "./dates";

export const PRICING_LABELS: Record<string, string> = {
  PER_SPOT: "Per spot",
  PACKAGE: "Package",
  MONTHLY: "Monthly",
};

export function contractStatus(c: Pick<Contract, "startDate" | "endDate">, today = todayIso()) {
  if (today < c.startDate) return { label: "Upcoming", tone: "slate" as const };
  if (today > c.endDate) return { label: "Ended", tone: "slate" as const };
  const left = daysBetween(today, c.endDate);
  if (left <= 30) return { label: `Ends in ${left} days`, tone: "amber" as const };
  return { label: "Active", tone: "green" as const };
}

export function packageBalance(c: Contract, bookings: Pick<Booking, "status">[]) {
  const used = bookings.filter((b) => b.status !== "MISSED").length;
  const aired = bookings.filter((b) => b.status === "AIRED").length;
  return { bought: c.packageSpots, booked: used, aired, remaining: c.packageSpots - used };
}

// Standard conditions printed on every agreement unless staff change them for a company.
export const DEFAULT_TERMS = [
  "Every spot is at most 60 seconds long.",
  "The sponsor approves each ad script and recording before it airs.",
];
