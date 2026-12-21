import type { Metadata } from "next";
import { PackagesSheet } from "@/components/print/PackagesSheet";
import { PrintButton } from "@/components/print/PrintButton";

export const metadata: Metadata = { title: "Sponsorship packages · Linkin’ Jam Radio Program" };

// Public page: the sponsorship offer from the Linkin' Jam letter, to share with new sponsors.
export default function PackagesPage() {
  return (
    <main className="space-y-4 p-4 md:p-8">
      <div className="no-print mx-auto flex max-w-[850px] justify-end">
        <PrintButton />
      </div>
      <PackagesSheet />
    </main>
  );
}
