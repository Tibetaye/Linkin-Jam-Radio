import type { Partner } from "@prisma/client";

function Field({
  name,
  label,
  defaultValue,
  type = "text",
  required,
}: {
  name: string;
  label: string;
  defaultValue?: string | null;
  type?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input className="input" id={name} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} />
    </div>
  );
}

function Area({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string | null }) {
  return (
    <div className="sm:col-span-2">
      <label className="label" htmlFor={name}>{label}</label>
      <textarea className="input" id={name} name={name} rows={2} defaultValue={defaultValue ?? ""} />
    </div>
  );
}

export function PartnerFields({ p }: { p?: Partner }) {
  return (
    <div className="space-y-6">
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Profile</legend>
        <Field name="name" label="Company name (English)" defaultValue={p?.name} required />
        <Field name="nameAm" label="Company name (Amharic)" defaultValue={p?.nameAm} />
        <Field name="sector" label="Sector" defaultValue={p?.sector} />
        <Field name="website" label="Website or social page" defaultValue={p?.website} />
        <Field name="address" label="Address and landmark" defaultValue={p?.address} />
        <div>
          <label className="label" htmlFor="preferredLang">Preferred language</label>
          <select className="input" id="preferredLang" name="preferredLang" defaultValue={p?.preferredLang ?? "am"}>
            <option value="am">Amharic</option>
            <option value="en">English</option>
          </select>
        </div>
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Legal and tax</legend>
        <Field name="tin" label="TIN" defaultValue={p?.tin} />
        <Field name="vatNumber" label="VAT registration number" defaultValue={p?.vatNumber} />
        <Field name="tradeLicense" label="Trade licence number" defaultValue={p?.tradeLicense} />
        <Field name="tradeLicenseExpiry" label="Trade licence expiry" type="date" defaultValue={p?.tradeLicenseExpiry} />
      </fieldset>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Brand and ad guidance</legend>
        <Area name="pronunciation" label="How to pronounce the brand name on air" defaultValue={p?.pronunciation} />
        <Area name="approvedClaims" label="Approved claims and slogans" defaultValue={p?.approvedClaims} />
        <Area name="wordsToAvoid" label="Words or claims to avoid" defaultValue={p?.wordsToAvoid} />
        <Area name="notes" label="Notes" defaultValue={p?.notes} />
      </fieldset>
    </div>
  );
}
