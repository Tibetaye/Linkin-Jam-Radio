"use client";

import { useActionState, useState } from "react";
import { addTeamMember, resetTeamPassword, type TeamResult } from "./actions";
import { ROLES } from "./roles";

function Credentials({ result, siteUrl }: { result: TeamResult; siteUrl: string }) {
  const [copied, setCopied] = useState(false);
  if (!result) return null;
  if (!result.ok) return <p className="mt-3 text-sm text-red-700">{result.error}</p>;
  const text =
    `Hello ${result.name}, here is your login for the Linkin' Jam app.\n` +
    `Website: ${siteUrl}/login\nLogin: ${result.login}\nPassword: ${result.password}\n` +
    `You will be asked to choose your own password the first time you sign in.`;
  return (
    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm" data-testid="team-credentials">
      <p className="font-semibold text-emerald-800">Login ready. Copy it now: the password is shown only once.</p>
      <p className="mt-2">Login: <b className="font-mono" data-testid="team-login">{result.login}</b></p>
      <p>Password: <b className="font-mono" data-testid="team-password">{result.password}</b></p>
      <pre className="mt-3 whitespace-pre-wrap rounded bg-white p-3 text-xs text-slate-700">{text}</pre>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>
          {copied ? "Copied" : "Copy message"}
        </button>
        <a className="btn-ghost" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">Send by WhatsApp</a>
      </div>
    </div>
  );
}

export function AddTeamMember({ siteUrl }: { siteUrl: string }) {
  const [state, action, pending] = useActionState(addTeamMember, null);
  return (
    <div>
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Name</span>
          <input className="input" name="name" required placeholder="e.g. Tata" />
        </label>
        <label className="block">
          <span className="label">Login: email or a username</span>
          <input className="input" name="login" required autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="e.g. owner or name@example.com" />
        </label>
        <label className="block sm:col-span-2">
          <span className="label">Role</span>
          <select className="input" name="role" defaultValue="OWNER">
            {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}: {r.note}</option>)}
          </select>
        </label>
        <button className="btn sm:col-span-2" disabled={pending}>{pending ? "Creating…" : "Create login and first password"}</button>
      </form>
      <Credentials result={state} siteUrl={siteUrl} />
    </div>
  );
}

export function ResetTeamPassword({ id, siteUrl }: { id: string; siteUrl: string }) {
  const [state, action, pending] = useActionState(resetTeamPassword, null);
  return (
    <div>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-ghost !px-2 !py-1 text-xs" disabled={pending}>{pending ? "…" : "New password"}</button>
      </form>
      <Credentials result={state} siteUrl={siteUrl} />
    </div>
  );
}
