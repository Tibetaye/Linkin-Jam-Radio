// Gregorian <-> Ethiopian calendar conversion using Julian Day Numbers.

export const ETH_MONTHS_AM = [
  "መስከረም", "ጥቅምት", "ኅዳር", "ታኅሣሥ", "ጥር", "የካቲት",
  "መጋቢት", "ሚያዝያ", "ግንቦት", "ሰኔ", "ሐምሌ", "ነሐሴ", "ጳጉሜን",
];

export const ETH_MONTHS_EN = [
  "Meskerem", "Tikimt", "Hidar", "Tahsas", "Tir", "Yekatit",
  "Megabit", "Miyazya", "Ginbot", "Sene", "Hamle", "Nehase", "Pagume",
];

// JDN of the day before Meskerem 1, year 1 (Amete Mihret), minus one cycle offset used below.
const ETHIOPIC_EPOCH_OFFSET = 1723856;

function gregorianToJdn(y: number, m: number, d: number): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * mm + 2) / 5) +
    365 * yy +
    Math.floor(yy / 4) -
    Math.floor(yy / 100) +
    Math.floor(yy / 400) -
    32045
  );
}

export type EthDate = { year: number; month: number; day: number };

export function toEthiopian(iso: string): EthDate {
  const [y, m, d] = iso.split("-").map(Number);
  const jdn = gregorianToJdn(y, m, d);
  const r = (jdn - ETHIOPIC_EPOCH_OFFSET) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor((jdn - ETHIOPIC_EPOCH_OFFSET) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  return { year, month: Math.floor(n / 30) + 1, day: (n % 30) + 1 };
}

export function formatEthiopian(iso: string, lang: "am" | "en" = "am"): string {
  const e = toEthiopian(iso);
  const names = lang === "am" ? ETH_MONTHS_AM : ETH_MONTHS_EN;
  return `${names[e.month - 1]} ${e.day}, ${e.year}`;
}
