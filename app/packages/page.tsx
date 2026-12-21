import type { Metadata } from "next";
import { COMPANY } from "@/lib/company";
import { birr, SPONSOR_PACKAGES } from "@/lib/packages";
import { LetterheadPage } from "@/components/print/Letterhead";
import { PrintButton } from "@/components/print/PrintButton";

export const metadata: Metadata = { title: "Sponsorship packages · Linkin’ Jam Radio Program" };

// Public page: the sponsorship offer from the Linkin' Jam letter, to share with new sponsors.
export default function PackagesPage() {
  return (
    <main className="space-y-4 p-4 md:p-8">
      <div className="no-print mx-auto flex max-w-[850px] justify-end">
        <PrintButton />
      </div>
      <LetterheadPage>
        <h1 className="text-center text-2xl font-bold">
          Sponsorship packages
          <span className="block text-lg text-brand-dark">ከ3 ወር እስከ 1 ዓመት የሚቆይ የስፖንሰርሺፕ አገልግሎት</span>
        </h1>
        <div className="mt-6 space-y-3 text-sm leading-relaxed">
          <p>
            The <b>{COMPANY.program}</b> airs on {COMPANY.station}, reaching {COMPANY.reach.charAt(0).toLowerCase() + COMPANY.reach.slice(1)}.
            The program brings news, entertainment, culture and general knowledge to a large and loyal audience.
          </p>
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {COMPANY.airtimes.map((a) => (
              <li key={a.days}>
                <b>{a.days}</b> ({a.daysAm}): {a.ethiopian} Ethiopian time, {a.local}
              </li>
            ))}
          </ul>
          <p>
            Sponsors get their one-minute ad three times a week, their products and news mentioned during the program, and a discount
            on every spot. Prices are in birr and include VAT.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {SPONSOR_PACKAGES.map((p) => (
            <section key={p.code} className="flex flex-col rounded-xl border-2 border-brand/30 p-4 print:break-inside-avoid">
              <h2 className="text-lg font-bold text-brand-dark">{p.name}<span className="ml-2 text-sm font-normal">{p.nameAm}</span></h2>
              <p className="text-xs text-slate-500">
                {birr(p.ratePerSpot)} per spot ({birr(p.discountPerSpot)} off each spot)
              </p>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  <tr>
                    <td className="py-1 pr-2">Airtime</td>
                    <td className="py-1 text-right text-xs text-slate-500">{birr(p.ratePerSpot)} × 3 a week × 4 × {p.months}</td>
                  </tr>
                  <tr><td /><td className="text-right">{birr(p.airtime)}</td></tr>
                  <tr>
                    <td className="py-1 pr-2">Ad production</td>
                    <td className="py-1 text-right">{p.production ? birr(p.production) : "Free"}</td>
                  </tr>
                  <tr className="border-t border-slate-300 font-bold">
                    <td className="py-1">Total, VAT included</td>
                    <td className="py-1 text-right">{birr(p.total)}</td>
                  </tr>
                </tbody>
              </table>
              <ul className="mt-3 list-disc space-y-1 pl-4 text-xs">
                {p.benefits.map((b, i) => (
                  <li key={b}>{b}<span className="block text-slate-500">{p.benefitsAm[i]}</span></li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <p className="mt-8 text-center text-sm">
          To sponsor the program, call <b>{COMPANY.phones.join(" or ")}</b>, or visit us at {COMPANY.address.join(", ")}.
        </p>
      </LetterheadPage>
    </main>
  );
}
