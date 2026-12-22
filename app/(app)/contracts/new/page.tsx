import Link from "next/link";
import { db } from "@/lib/db";
import { addDays, todayIso } from "@/lib/dates";
import { birr, packageByCode, SPONSOR_PACKAGES } from "@/lib/packages";
import { Empty, PageHeader } from "@/components/ui";
import { ContractFields, type ContractPreset } from "../ContractFields";
import { createContract } from "../actions";
import { requireStaff } from "@/lib/auth";

function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return addDays(dt.toISOString().slice(0, 10), -1);
}

export default async function NewContractPage({ searchParams }: { searchParams: Promise<{ partner?: string; pkg?: string }> }) {
  await requireStaff();
  const { partner, pkg } = await searchParams;
  const partners = await db.partner.findMany({ orderBy: { name: "asc" } });
  const chosen = packageByCode(pkg);
  const preset: ContractPreset | undefined = chosen && {
    title: `Sponsorship package: ${chosen.name}`,
    endDate: addMonths(todayIso(), chosen.months),
    pricingModel: "PACKAGE",
    spotsPerWeek: chosen.spotsPerWeek,
    ratePerSpot: chosen.ratePerSpot * 100,
    packageSpots: chosen.spotsPerWeek * 4 * chosen.months,
    packagePrice: chosen.airtime * 100,
    productionFee: chosen.production * 100,
    sponsorPackage: chosen.code,
    pricesIncludeVat: true,
    benefits: chosen.benefits.map((b, i) => `${b} / ${chosen.benefitsAm[i]}`).join("\n"),
  };
  const q = (code?: string) => `/contracts/new?${new URLSearchParams({ ...(partner ? { partner } : {}), ...(code ? { pkg: code } : {}) })}`;
  return (
    <div className="max-w-3xl">
      <PageHeader title="New contract" am="አዲስ ውል" />
      {partners.length === 0 ? (
        <Empty>Add a partner first.</Empty>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-4">
            {SPONSOR_PACKAGES.map((p) => (
              <Link
                key={p.code}
                href={q(p.code)}
                className={`card !p-3 text-sm hover:border-brand ${chosen?.code === p.code ? "border-brand ring-2 ring-brand/30" : ""}`}
              >
                <span className="block font-semibold">{p.name} package</span>
                <span className="block text-xs text-slate-500">{birr(p.total)}, {p.production ? `includes ${birr(p.production)} production` : "production free"}</span>
              </Link>
            ))}
            <Link href={q()} className={`card !p-3 text-sm hover:border-brand ${!chosen ? "border-brand ring-2 ring-brand/30" : ""}`}>
              <span className="block font-semibold">Custom contract</span>
              <span className="block text-xs text-slate-500">Per spot, package or monthly</span>
            </Link>
          </div>
          <p className="mb-3 text-sm text-slate-600">
            {chosen
              ? `The ${chosen.name} package is filled in below. Change anything for this company before saving: price per spot, number of spots, dates, production fee, VAT, what’s included and the conditions.`
              : "Pick a standard package to fill in the form, or enter your own terms."}
          </p>
          <form key={chosen?.code ?? "custom"} action={createContract} className="card space-y-4">
            <div>
              <label className="label" htmlFor="partnerId">Partner</label>
              <select className="input" id="partnerId" name="partnerId" defaultValue={partner}>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <ContractFields preset={preset} />
            <button className="btn">Save contract</button>
          </form>
        </>
      )}
    </div>
  );
}
