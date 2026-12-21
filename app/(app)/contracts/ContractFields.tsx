import type { Contract } from "@prisma/client";
import { addDays, todayIso } from "@/lib/dates";
import { SHOWS, type ShowCode } from "@/lib/shows";
import { DEFAULT_TERMS } from "@/lib/contracts";

const etb = (santim?: number) => (santim ? (santim / 100).toFixed(2) : "");

export type ContractPreset = Partial<Pick<Contract,
  "title" | "endDate" | "pricingModel" | "spotsPerWeek" | "ratePerSpot" | "packageSpots" | "packagePrice" | "productionFee" | "sponsorPackage" | "pricesIncludeVat" | "benefits" | "terms" | "notes">>;

export function ContractFields({ c, preset }: { c?: Contract; preset?: ContractPreset }) {
  const today = todayIso();
  const v: ContractPreset & Partial<Contract> = { ...preset, ...c };
  const shows = (c?.shows ?? "SAT,TUE,THU").split(",");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label" htmlFor="title">Contract title</label>
        <input className="input" id="title" name="title" defaultValue={v.title ?? ""} placeholder="e.g. Holiday campaign 2027" required />
      </div>
      <div>
        <label className="label" htmlFor="startDate">Start date</label>
        <input className="input" id="startDate" name="startDate" type="date" defaultValue={c?.startDate ?? today} required />
      </div>
      <div>
        <label className="label" htmlFor="endDate">End date</label>
        <input className="input" id="endDate" name="endDate" type="date" defaultValue={v.endDate ?? addDays(today, 90)} required />
      </div>
      <div className="sm:col-span-2">
        <span className="label">Shows</span>
        <div className="flex flex-wrap gap-4 text-sm">
          {(Object.keys(SHOWS) as ShowCode[]).map((s) => (
            <label key={s}>
              <input type="checkbox" name={`show_${s}`} defaultChecked={shows.includes(s)} /> {SHOWS[s].name}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label className="label" htmlFor="pricingModel">Pricing model</label>
        <select className="input" id="pricingModel" name="pricingModel" defaultValue={v.pricingModel ?? "PER_SPOT"}>
          <option value="PER_SPOT">Per spot (billed for spots aired)</option>
          <option value="PACKAGE">Package (block of spots paid up front)</option>
          <option value="MONTHLY">Monthly (fixed monthly fee)</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="spotsPerWeek">Spots per week</label>
        <input className="input" id="spotsPerWeek" name="spotsPerWeek" type="number" min={0} max={36} defaultValue={v.spotsPerWeek ?? 3} />
      </div>
      <div>
        <label className="label" htmlFor="ratePerSpot">Rate per spot, ETB (per spot)</label>
        <input className="input" id="ratePerSpot" name="ratePerSpot" inputMode="decimal" defaultValue={etb(v.ratePerSpot)} />
      </div>
      <div>
        <label className="label" htmlFor="monthlyFee">Monthly fee, ETB (monthly)</label>
        <input className="input" id="monthlyFee" name="monthlyFee" inputMode="decimal" defaultValue={etb(v.monthlyFee)} />
      </div>
      <div>
        <label className="label" htmlFor="packageSpots">Spots in package (package)</label>
        <input className="input" id="packageSpots" name="packageSpots" type="number" min={0} defaultValue={v.packageSpots ?? 0} />
      </div>
      <div>
        <label className="label" htmlFor="packagePrice">Package airtime price, ETB (package)</label>
        <input className="input" id="packagePrice" name="packagePrice" inputMode="decimal" defaultValue={etb(v.packagePrice)} />
      </div>
      <div>
        <label className="label" htmlFor="productionFee">Ad production fee, ETB (added to the first invoice)</label>
        <input className="input" id="productionFee" name="productionFee" inputMode="decimal" defaultValue={etb(v.productionFee)} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="pricesIncludeVat" defaultChecked={v.pricesIncludeVat ?? false} />
        The prices above already include VAT (as in the sponsorship packages)
      </label>
      <input type="hidden" name="sponsorPackage" value={v.sponsorPackage ?? ""} />
      <div>
        <label className="label" htmlFor="paymentTermsDays">Payment due after (days)</label>
        <input className="input" id="paymentTermsDays" name="paymentTermsDays" type="number" min={0} defaultValue={v.paymentTermsDays ?? 15} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="benefits">What’s included for this company (one per line, printed on the agreement)</label>
        <textarea className="input" id="benefits" name="benefits" rows={5} defaultValue={v.benefits ?? ""} placeholder="e.g. Discount on the price" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="terms">Conditions (one per line, printed on the agreement)</label>
        <textarea className="input" id="terms" name="terms" rows={4} defaultValue={v.terms ?? DEFAULT_TERMS.join("\n")} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="notes">Notes</label>
        <textarea className="input" id="notes" name="notes" rows={2} defaultValue={v.notes ?? ""} />
      </div>
    </div>
  );
}
