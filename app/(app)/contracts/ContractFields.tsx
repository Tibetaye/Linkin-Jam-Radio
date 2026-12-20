import type { Contract } from "@prisma/client";
import { addDays, todayIso } from "@/lib/dates";
import { SHOWS, type ShowCode } from "@/lib/shows";

const etb = (santim?: number) => (santim ? (santim / 100).toFixed(2) : "");

export function ContractFields({ c }: { c?: Contract }) {
  const today = todayIso();
  const shows = (c?.shows ?? "SAT,TUE,THU").split(",");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label" htmlFor="title">Contract title</label>
        <input className="input" id="title" name="title" defaultValue={c?.title ?? ""} placeholder="e.g. Holiday campaign 2027" required />
      </div>
      <div>
        <label className="label" htmlFor="startDate">Start date</label>
        <input className="input" id="startDate" name="startDate" type="date" defaultValue={c?.startDate ?? today} required />
      </div>
      <div>
        <label className="label" htmlFor="endDate">End date</label>
        <input className="input" id="endDate" name="endDate" type="date" defaultValue={c?.endDate ?? addDays(today, 90)} required />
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
        <select className="input" id="pricingModel" name="pricingModel" defaultValue={c?.pricingModel ?? "PER_SPOT"}>
          <option value="PER_SPOT">Per spot (billed for spots aired)</option>
          <option value="PACKAGE">Package (block of spots paid up front)</option>
          <option value="MONTHLY">Monthly (fixed monthly fee)</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="spotsPerWeek">Spots per week</label>
        <input className="input" id="spotsPerWeek" name="spotsPerWeek" type="number" min={0} max={36} defaultValue={c?.spotsPerWeek ?? 3} />
      </div>
      <div>
        <label className="label" htmlFor="ratePerSpot">Rate per spot, ETB excl. VAT (per spot)</label>
        <input className="input" id="ratePerSpot" name="ratePerSpot" inputMode="decimal" defaultValue={etb(c?.ratePerSpot)} />
      </div>
      <div>
        <label className="label" htmlFor="monthlyFee">Monthly fee, ETB excl. VAT (monthly)</label>
        <input className="input" id="monthlyFee" name="monthlyFee" inputMode="decimal" defaultValue={etb(c?.monthlyFee)} />
      </div>
      <div>
        <label className="label" htmlFor="packageSpots">Spots in package (package)</label>
        <input className="input" id="packageSpots" name="packageSpots" type="number" min={0} defaultValue={c?.packageSpots ?? 0} />
      </div>
      <div>
        <label className="label" htmlFor="packagePrice">Package price, ETB excl. VAT (package)</label>
        <input className="input" id="packagePrice" name="packagePrice" inputMode="decimal" defaultValue={etb(c?.packagePrice)} />
      </div>
      <div>
        <label className="label" htmlFor="paymentTermsDays">Payment due after (days)</label>
        <input className="input" id="paymentTermsDays" name="paymentTermsDays" type="number" min={0} defaultValue={c?.paymentTermsDays ?? 15} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="notes">Notes</label>
        <textarea className="input" id="notes" name="notes" rows={2} defaultValue={c?.notes ?? ""} />
      </div>
    </div>
  );
}
