import type { Letter } from "@prisma/client";
import { COMPANY } from "@/lib/company";
import { formatGregorian } from "@/lib/dates";
import { formatEthiopian } from "@/lib/ethiopian";
import { LetterheadPage } from "./Letterhead";

export function LetterDocument({ l }: { l: Pick<Letter, "to" | "date" | "subject" | "body" | "closing" | "signer"> }) {
  return (
    <LetterheadPage>
      <div className="flex flex-wrap justify-between gap-6">
        <div className="min-w-60 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">To</p>
          <p className="whitespace-pre-line border-b border-slate-200 pb-2">{l.to}</p>
        </div>
        <div className="w-56">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Date</p>
          <p className="border-b border-slate-200 pb-2">
            {l.date ? <>{formatEthiopian(l.date)}<span className="block text-xs text-slate-500">{formatGregorian(l.date)}</span></> : "\u00a0"}
          </p>
        </div>
      </div>
      <div className="mt-8 space-y-4 text-[15px] leading-relaxed">
        {l.subject && <p className="font-semibold">ጉዳዩ፦ {l.subject}</p>}
        <p className="whitespace-pre-line">{l.body}</p>
        <p className="pt-4">{l.closing}</p>
        <p>{COMPANY.nameAm}</p>
        <div className="pt-12">
          <p>{l.signer}</p>
          <p>ሀዋሳ፣ ኢትዮጵያ</p>
          <p>ስልክ፡ {COMPANY.phones.join(" / ")}</p>
        </div>
      </div>
    </LetterheadPage>
  );
}
