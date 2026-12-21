"use client";

import { useActionState, useState } from "react";
import { createPartnerLogin, resetPartnerPassword, type LoginResult } from "./loginActions";

function Credentials({ result, siteUrl, partnerName }: { result: LoginResult; siteUrl: string; partnerName: string }) {
  const [copied, setCopied] = useState(false);
  if (!result) return null;
  if (!result.ok) return <p className="mt-3 text-sm text-red-700">{result.error}</p>;
  const text =
    `Hello ${result.name}, here is your ${partnerName} login for the Linkin' Jam partner page.\n` +
    `Website: ${siteUrl}/login\nUsername: ${result.username}\nPassword: ${result.password}\n` +
    `You will be asked to choose your own password the first time you sign in.`;
  return (
    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm" data-testid="credentials">
      <p className="font-semibold text-emerald-800">Login ready. Copy it now: the password is shown only once.</p>
      <p className="mt-2">Username: <b className="font-mono" data-testid="cred-username">{result.username}</b></p>
      <p>Password: <b className="font-mono" data-testid="cred-password">{result.password}</b></p>
      <pre className="mt-3 whitespace-pre-wrap rounded bg-white p-3 text-xs text-slate-700">{text}</pre>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-ghost"
          onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}
        >
          {copied ? "Copied" : "Copy message"}
        </button>
        <a className="btn-ghost" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          Send by WhatsApp
        </a>
      </div>
    </div>
  );
}

export function NewPartnerLogin({ partnerId, partnerName, siteUrl }: { partnerId: string; partnerName: string; siteUrl: string }) {
  const [state, action, pending] = useActionState(createPartnerLogin, null);
  return (
    <div>
      <form action={action} className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3">
        <input type="hidden" name="partnerId" value={partnerId} />
        <input className="input" name="name" placeholder="Person's name (optional)" />
        <input className="input" name="username" placeholder="Username (leave empty to make one)" autoComplete="off" />
        <button className="btn" disabled={pending}>{pending ? "Creating…" : "Create username and password"}</button>
      </form>
      <Credentials result={state} siteUrl={siteUrl} partnerName={partnerName} />
    </div>
  );
}

export function ResetPartnerPassword({ id, partnerName, siteUrl }: { id: string; partnerName: string; siteUrl: string }) {
  const [state, action, pending] = useActionState(resetPartnerPassword, null);
  return (
    <div>
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-ghost !px-2 !py-1 text-xs" disabled={pending}>{pending ? "…" : "New password"}</button>
      </form>
      <Credentials result={state} siteUrl={siteUrl} partnerName={partnerName} />
    </div>
  );
}
