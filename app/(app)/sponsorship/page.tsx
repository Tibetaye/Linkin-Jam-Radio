import Link from "next/link";
import { appUrl } from "@/lib/appUrl";
import { PackagesSheet } from "@/components/print/PackagesSheet";
import { PrintButton } from "@/components/print/PrintButton";
import { SPONSOR_PACKAGES } from "@/lib/packages";
import { requireStaff } from "@/lib/auth";

export default async function SponsorshipPage() {
  await requireStaff();
  const share = `${await appUrl()}/packages`;
  return (
    <div className="space-y-4">
      <div className="no-print card flex flex-wrap items-center justify-between gap-3 text-sm">
        <p>
          Share this page with new sponsors (no sign-in needed):{" "}
          <a className="font-medium text-brand-dark underline" href={share} target="_blank" rel="noreferrer">{share}</a>
        </p>
        <div className="flex flex-wrap gap-2">
          <a className="btn-ghost" href={`https://wa.me/?text=${encodeURIComponent(`Linkin' Jam Radio Program sponsorship packages: ${share}`)}`} target="_blank" rel="noreferrer">Send by WhatsApp</a>
          <PrintButton />
        </div>
      </div>
      <div className="no-print flex flex-wrap gap-2">
        {SPONSOR_PACKAGES.map((p) => (
          <Link key={p.code} className="btn" href={`/contracts/new?pkg=${p.code}`}>Start a {p.name} contract</Link>
        ))}
      </div>
      <PackagesSheet />
    </div>
  );
}
