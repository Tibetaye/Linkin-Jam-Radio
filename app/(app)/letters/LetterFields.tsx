import type { Letter } from "@prisma/client";
import { todayIso } from "@/lib/dates";

export function LetterFields({ l, to }: { l?: Letter; to?: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor="to">To / ለ (one line per row)</label>
        <textarea className="input" id="to" name="to" rows={3} defaultValue={l?.to ?? to ?? ""} required />
      </div>
      <div>
        <label className="label" htmlFor="date">Date</label>
        <input className="input" id="date" name="date" type="date" defaultValue={l?.date ?? todayIso()} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="subject">Subject / ጉዳዩ</label>
        <input className="input" id="subject" name="subject" defaultValue={l?.subject ?? ""} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="body">Letter / ደብዳቤ</label>
        <textarea className="input min-h-72" id="body" name="body" defaultValue={l?.body ?? ""} required />
      </div>
      <div>
        <label className="label" htmlFor="closing">Closing</label>
        <input className="input" id="closing" name="closing" defaultValue={l?.closing ?? "ከአክብሮት ጋር"} />
      </div>
      <div>
        <label className="label" htmlFor="signer">Signed by</label>
        <input className="input" id="signer" name="signer" defaultValue={l?.signer ?? "Linkin’ Jam Radio Program"} />
      </div>
    </div>
  );
}
