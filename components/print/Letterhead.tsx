import Image from "next/image";
import { COMPANY } from "@/lib/company";

// The Linkin' Jam letterhead, for invoices, contracts, letters and the packages page.
// Orange and yellow bar on top and bottom, logo and name on the left, address and phones on the right,
// the services bar, and the tagline with social accounts in the footer.

function Bar() {
  return (
    <div className="flex h-2 w-full" aria-hidden>
      <div className="h-full w-[70%] bg-brand" />
      <div className="h-full w-[30%] bg-gold" />
    </div>
  );
}

function Icon({ kind }: { kind: string }) {
  const paths: Record<string, string> = {
    pin: "M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z",
    phone: "M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1Z",
    TikTok: "M16.5 3a4.5 4.5 0 0 0 4.5 4.5v3a7.4 7.4 0 0 1-4.5-1.5v6.5A6.5 6.5 0 1 1 10 9v3.1a3.5 3.5 0 1 0 3.5 3.4V3Z",
    YouTube: "M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15V9l5.2 3Z",
    Facebook: "M14 8V6.5c0-.7.2-1.5 1.5-1.5H17V2h-2.6C11.6 2 11 4 11 5.8V8H9v3h2v11h3V11h2.4l.6-3Z",
  };
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden>
      <path d={paths[kind]} />
    </svg>
  );
}

export function LetterheadHeader() {
  return (
    <header>
      <div className="flex flex-wrap items-start justify-between gap-6 px-8 pt-8">
        <div className="flex items-center gap-4">
          <Image src="/logo.png" alt="Linkin’ Jam logo" width={120} height={92} priority />
          <div>
            <p className="text-4xl font-bold leading-none text-ink">
              Linkin’ <span className="text-brand">Jam</span>
            </p>
            <p className="mt-2 text-xs font-semibold tracking-[0.45em] text-slate-700">RADIO PROGRAM</p>
            <div className="my-2 h-0.5 w-14 bg-gold" />
            <p className="text-[10px] tracking-[0.2em] text-slate-500">{COMPANY.name.toUpperCase()}</p>
            <p className="text-xs text-brand">{COMPANY.nameAm}</p>
          </div>
        </div>
        <div className="space-y-3 text-xs text-slate-600">
          <div className="flex gap-2">
            <span className="text-brand"><Icon kind="pin" /></span>
            <div>{COMPANY.address.map((l) => <p key={l}>{l}</p>)}</div>
          </div>
          <div className="flex gap-2">
            <span className="text-brand"><Icon kind="phone" /></span>
            <div>{COMPANY.phones.map((l) => <p key={l}>{l}</p>)}</div>
          </div>
          {(COMPANY.tin || COMPANY.vatNumber) && (
            <p className="pl-6">{COMPANY.tin && `TIN ${COMPANY.tin}`}{COMPANY.tin && COMPANY.vatNumber && " · "}{COMPANY.vatNumber && `VAT ${COMPANY.vatNumber}`}</p>
          )}
        </div>
      </div>
      <div className="mx-8 mt-6 rounded-full bg-brand-soft py-2 text-center text-[11px] font-semibold tracking-[0.25em] text-slate-700">
        {COMPANY.services.map((s, i) => (
          <span key={s}>
            {i > 0 && <span className="mx-3 text-brand">•</span>}
            {s.toUpperCase()}
          </span>
        ))}
      </div>
    </header>
  );
}

export function LetterheadFooter() {
  return (
    <footer className="px-8 pb-6">
      <p className="text-center text-sm italic text-brand">“{COMPANY.tagline}”</p>
      <div className="mt-2 h-px w-full bg-brand" />
      <div className="mt-3 flex flex-wrap justify-center gap-x-8 gap-y-2 text-xs text-slate-600">
        {COMPANY.socials.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white"><Icon kind={s.name} /></span>
            {s.handle}
          </span>
        ))}
      </div>
    </footer>
  );
}

// A full letterhead page. Children are the body of the document.
export function LetterheadPage({ children }: { children: React.ReactNode }) {
  return (
    <article className="letterhead mx-auto flex min-h-[1100px] max-w-[850px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm print:min-h-0 print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      <Bar />
      <LetterheadHeader />
      <div className="flex-1 px-8 py-8 sm:px-14">{children}</div>
      <LetterheadFooter />
      <Bar />
    </article>
  );
}
