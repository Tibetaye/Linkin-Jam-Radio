import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { appUrl } from "@/lib/appUrl";
import { Badge, PageHeader } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { changeMyPassword, changeRole, removeTeamMember } from "./actions";
import { AddTeamMember, ResetTeamPassword } from "./TeamForms";
import { canManageTeam, roleLabel, ROLES } from "./roles";
import { PasswordFields, PW_ERRORS } from "./PasswordFields";

export const dynamic = "force-dynamic";

// The team: who can sign in to the app, and with which role. The owner or an admin adds people here.
export default async function TeamPage({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireStaff();
  const { err, ok } = await searchParams;
  const [staff, siteUrl] = await Promise.all([db.staff.findMany({ orderBy: [{ createdAt: "asc" }] }), appUrl()]);
  const manage = canManageTeam(me.role);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Team" am="ቡድን" />
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{PW_ERRORS[err] ?? err}</p>}
      {ok && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{ok}</p>}

      {manage && (
        <section className="card space-y-3" id="add">
          <div>
            <h2 className="font-semibold">Add a person: owner, admin or staff</h2>
            <p className="text-sm text-slate-600">
              The app makes a first password and shows it once. Send it to the person; they choose their own password the first time they sign in at {siteUrl}/login.
            </p>
          </div>
          <AddTeamMember siteUrl={siteUrl} />
        </section>
      )}

      <section className="card">
        <h2 className="mb-3 font-semibold">People who can sign in</h2>
        <ul className="space-y-2 text-sm">
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 p-3">
              <span>
                <b>{s.name}</b> {s.id === me.id && <span className="text-xs text-slate-500">(you)</span>}
                <span className="block font-mono text-xs">{s.email}</span>
                <span className="block text-xs text-slate-500">
                  {s.mustChangePassword ? "has not chosen a password yet" : s.lastLoginAt ? `last signed in ${s.lastLoginAt.toISOString().slice(0, 10)}` : "active"}
                </span>
              </span>
              <span className="flex flex-wrap items-start gap-2">
                {manage && s.id !== me.id ? (
                  <form action={changeRole} className="flex items-center gap-1">
                    <input type="hidden" name="id" value={s.id} />
                    <select className="input !py-1 text-xs" name="role" defaultValue={s.role}>
                      {ROLES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
                    </select>
                    <button className="btn-ghost !px-2 !py-1 text-xs">Save</button>
                  </form>
                ) : (
                  <Badge tone={canManageTeam(s.role) ? "brand" : "slate"}>{roleLabel(s.role)}</Badge>
                )}
                {manage && s.id !== me.id && <ResetTeamPassword id={s.id} siteUrl={siteUrl} />}
                {manage && s.id !== me.id && (
                  <form action={removeTeamMember}>
                    <input type="hidden" name="id" value={s.id} />
                    <ConfirmButton className="btn-ghost !px-2 !py-1 text-xs text-red-700" message={`Remove ${s.name}? They will no longer be able to sign in.`}>Remove</ConfirmButton>
                  </form>
                )}
              </span>
            </li>
          ))}
        </ul>
        {!manage && <p className="mt-3 text-xs text-slate-500">Only the owner or an admin can add or change people.</p>}
      </section>

      <form id="me" action={changeMyPassword} className="card scroll-mt-4 space-y-3">
        <h2 className="font-semibold">Change my password</h2>
        <input type="hidden" name="back" value="/staff" />
        <PasswordFields />
        <button className="btn-ghost">Save my new password</button>
      </form>
    </div>
  );
}
