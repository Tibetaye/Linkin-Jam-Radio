import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createPartnerSession, hashPassword, partnerPasswordMatches, requirePartner } from "@/lib/auth";
import { PageHeader } from "@/components/ui";

async function changePassword(fd: FormData) {
  "use server";
  const user = await requirePartner();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const again = String(fd.get("again") ?? "");
  if (!partnerPasswordMatches(user, current)) redirect("/portal/password?err=current");
  if (next.length < 8) redirect("/portal/password?err=short");
  if (next !== again) redirect("/portal/password?err=match");
  if (next === current) redirect("/portal/password?err=same");
  const updated = await db.partnerUser.update({ where: { id: user.id }, data: { passwordHash: hashPassword(next), mustChangePassword: false } });
  await createPartnerSession(updated); // stay signed in here; other devices are signed out
  redirect("/portal?pw=1");
}

const ERRORS: Record<string, string> = {
  current: "The current password is not right.",
  short: "The new password needs at least 8 characters.",
  match: "The two new passwords are not the same.",
  same: "Choose a password different from the one you were given.",
};

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const user = await requirePartner();
  const { err } = await searchParams;
  return (
    <div className="max-w-md">
      <PageHeader title="Choose your password" am="የራስዎን የይለፍ ቃል ይምረጡ" />
      {user.mustChangePassword && (
        <p className="mb-4 rounded-lg bg-brand-soft p-3 text-sm">
          Welcome, {user.name}. Please replace the password you were given with one only you know.
        </p>
      )}
      <form action={changePassword} className="card space-y-4">
        <div>
          <label className="label" htmlFor="current">Current password / አሁን ያለው የይለፍ ቃል</label>
          <input className="input" id="current" name="current" type="password" required autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </div>
        <div>
          <label className="label" htmlFor="next">New password (at least 8 characters) / አዲስ የይለፍ ቃል</label>
          <input className="input" id="next" name="next" type="password" required minLength={8} autoComplete="new-password" />
        </div>
        <div>
          <label className="label" htmlFor="again">New password again / አዲሱን ይድገሙ</label>
          <input className="input" id="again" name="again" type="password" required minLength={8} autoComplete="new-password" />
        </div>
        {err && ERRORS[err] && <p className="text-sm text-red-700">{ERRORS[err]}</p>}
        <button className="btn w-full">Save password / አስቀምጥ</button>
      </form>
    </div>
  );
}
