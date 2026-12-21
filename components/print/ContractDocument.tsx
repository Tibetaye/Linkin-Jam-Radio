import type { Contract, Partner } from "@prisma/client";
import { COMPANY } from "@/lib/company";
import { formatGregorian } from "@/lib/dates";
import { formatEthiopian } from "@/lib/ethiopian";
import { formatEtb, vatOf } from "@/lib/money";
import { packageByCode } from "@/lib/packages";
import { DEFAULT_TERMS } from "@/lib/contracts";
import { parseShows, SHOWS } from "@/lib/shows";
import { LetterheadPage } from "./Letterhead";

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
  <tr>
    <th className="w-1/3 border-b border-slate-100 py-2 pr-4 text-left align-top text-xs font-semibold uppercase tracking-wide text-slate-500">{k}</th>
    <td className="border-b border-slate-100 py-2">{children}</td>
  </tr>
);

function DualDate({ iso }: { iso: string }) {
  return <>{formatGregorian(iso)} ({formatEthiopian(iso)})</>;
}

// The contract on the company letterhead, shared by the staff and partner views.
export function ContractDocument({ c }: { c: Contract & { partner: Partner } }) {
  const pkg = packageByCode(c.sponsorPackage);
  const shows = parseShows(c.shows);
  const base =
    c.pricingModel === "PACKAGE" ? c.packagePrice : c.pricingModel === "MONTHLY" ? c.monthlyFee : 0;
  const subtotal = base + c.productionFee;
  const lines = (t: string | null) => (t ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  // Old package contracts without their own list fall back to the standard package wording.
  const benefits = c.benefits ? lines(c.benefits) : pkg ? pkg.benefits.map((b, i) => `${b} / ${pkg.benefitsAm[i]}`) : [];
  const terms = c.terms !== null ? lines(c.terms) : DEFAULT_TERMS;
  return (
    <LetterheadPage>
      <div className="flex flex-wrap justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">To / ለ</p>
          <p className="font-semibold">{c.partner.name}</p>
          {c.partner.nameAm && <p>{c.partner.nameAm}</p>}
          {c.partner.address && <p className="text-sm">{c.partner.address}</p>}
          {c.partner.tin && <p className="text-sm">TIN {c.partner.tin}</p>}
        </div>
        <div className="text-sm sm:text-right">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Date / ቀን</p>
          <p><DualDate iso={c.createdAt.toISOString().slice(0, 10)} /></p>
          <p className="text-xs text-slate-500">Ref. LJ-{c.id.slice(-6).toUpperCase()}</p>
        </div>
      </div>

      <h1 className="mt-8 text-center text-xl font-bold">
        {pkg ? "SPONSORSHIP AGREEMENT" : "ADVERTISING AGREEMENT"}
        <span className="block text-base text-brand-dark">{pkg ? "የስፖንሰርሺፕ ውል" : "የማስታወቂያ ውል"}</span>
      </h1>
      <p className="mt-4 text-sm leading-relaxed">
        This agreement is between <b>{COMPANY.name}</b>, producer of the {COMPANY.program} on {COMPANY.station}, and{" "}
        <b>{c.partner.name}</b> (the sponsor), for radio advertising on the program. {COMPANY.reach}.
      </p>

      <table className="mt-6 w-full text-sm">
        <tbody>
          <Row k="Agreement">{c.title}{pkg && ` (${pkg.name} package / ${pkg.nameAm})`}</Row>
          <Row k="Period"><DualDate iso={c.startDate} /> to <DualDate iso={c.endDate} /></Row>
          <Row k="Programs">
            {shows.map((s) => SHOWS[s].name).join(", ")}
            <span className="block text-xs text-slate-500">
              {COMPANY.airtimes.map((a) => `${a.days}, ${a.ethiopian} Ethiopian time (${a.local})`).join("; ")}
            </span>
          </Row>
          <Row k="Spots">
            {c.spotsPerWeek} spots a week, each exactly 60 seconds
            {c.pricingModel === "PACKAGE" && `, ${c.packageSpots} spots in total`}
          </Row>
          {c.pricingModel === "PER_SPOT" && <Row k="Price per spot">{formatEtb(c.ratePerSpot)}, billed for the spots aired</Row>}
          {c.pricingModel === "PACKAGE" && (
            <Row k="Airtime">
              {c.ratePerSpot > 0 && `${formatEtb(c.ratePerSpot)} per spot × ${c.packageSpots} spots = `}
              {formatEtb(c.packagePrice)}
            </Row>
          )}
          {c.pricingModel === "MONTHLY" && <Row k="Monthly fee">{formatEtb(c.monthlyFee)} a month</Row>}
          <Row k="Ad production">
            {c.productionFee > 0 ? formatEtb(c.productionFee) : pkg ? "Free" : "As agreed"}
            {pkg && <span className="block text-xs text-slate-500">Re-made free of charge {pkg.productions === 1 ? "once" : pkg.productions === 2 ? "twice" : `${pkg.productions} times`}</span>}
          </Row>
          {subtotal > 0 && c.pricingModel !== "MONTHLY" && (
            <Row k="Total">
              {c.pricesIncludeVat ? (
                <><b>{formatEtb(subtotal)}</b>, VAT included</>
              ) : (
                <>{formatEtb(subtotal)} + VAT 15% {formatEtb(vatOf(subtotal))} = <b>{formatEtb(subtotal + vatOf(subtotal))}</b></>
              )}
            </Row>
          )}
          <Row k="Payment">
            {pkg ? `In ${pkg.installments === 1 ? "one installment" : `${pkg.installments} installments`}, ` : ""}
            within {c.paymentTermsDays} days of each invoice
          </Row>
        </tbody>
      </table>

      {benefits.length > 0 && (
        <div className="mt-6">
          <p className="text-sm font-semibold">Included / የተካተቱ</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {benefits.map((b) => {
              const [en, am] = b.split(" / ");
              return <li key={b}>{en}{am && <span className="block text-xs text-slate-500">{am}</span>}</li>;
            })}
          </ul>
        </div>
      )}

      <div className="mt-6 text-sm">
        <p className="font-semibold">Conditions / ሁኔታዎች</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {terms.map((t) => <li key={t}>{t}</li>)}
          <li>{c.pricesIncludeVat ? "Prices include VAT at 15%." : "Prices exclude VAT; invoices add VAT at 15%."}</li>
          {c.notes && <li>{c.notes}</li>}
        </ul>
      </div>

      <div className="mt-14 grid gap-10 text-sm sm:grid-cols-2">
        {[COMPANY.name, c.partner.name].map((who) => (
          <div key={who}>
            <p className="font-semibold">For {who}</p>
            <p className="mt-10 border-t border-slate-400 pt-1 text-xs text-slate-500">Name, signature and stamp</p>
            <p className="mt-6 border-t border-slate-400 pt-1 text-xs text-slate-500">Date</p>
          </div>
        ))}
      </div>
    </LetterheadPage>
  );
}
