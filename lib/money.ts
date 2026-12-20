// Money is stored as integer santim (1 ETB = 100 santim).

export const VAT_RATE = 0.15;

export function etbToSantim(value: string | number | null | undefined): number {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function formatEtb(santim: number): string {
  return (
    "ETB " +
    (santim / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

export function vatOf(subtotal: number): number {
  return Math.round(subtotal * VAT_RATE);
}
