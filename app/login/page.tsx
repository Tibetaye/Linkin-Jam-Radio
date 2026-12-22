import Image from "next/image";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import Link from "next/link";
import { createPartnerSession, createSession, currentPartnerUser, currentStaff, destroyPartnerSession, destroySession, partnerPasswordMatches, verifyPassword } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import { clearFailures, recordFailure, tooManyTries } from "@/lib/loginLimit";

export const dynamic = "force-dynamic";

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const username = email.replace(/\s+/g, "");
  const password = String(formData.get("password") ?? "");
  if (await tooManyTries(username)) redirect("/login?error=wait");
  // One sign-in page for staff and partner companies. Signing in as one ends the other session,
  // so a staff member can test a partner login on the same phone.
  const staff = await db.staff.findUnique({ where: { email } });
  if (staff && verifyPassword(password, staff.passwordHash)) {
    await clearFailures(username);
    await destroyPartnerSession();
    await createSession(staff);
    await db.staff.update({ where: { id: staff.id }, data: { lastLoginAt: new Date() } });
    redirect(staff.mustChangePassword ? "/password" : "/");
  }
  const partnerUser = await db.partnerUser.findUnique({ where: { username } });
  if (partnerUser && !partnerUser.active) redirect("/login?error=off");
  if (partnerUser && partnerPasswordMatches(partnerUser, password)) {
    await db.partnerUser.update({ where: { id: partnerUser.id }, data: { lastLoginAt: new Date() } });
    await clearFailures(username);
    await destroySession();
    await createPartnerSession(partnerUser);
    redirect(partnerUser.mustChangePassword ? "/portal/password" : "/portal");
  }
  await recordFailure(username);
  redirect("/login?error=1");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await db.staff.count()) === 0) redirect("/setup");
  const { error } = await searchParams;
  // Already signed in: say so and offer to continue, but still allow signing in as someone else.
  const staffNow = await currentStaff();
  const partnerNow = staffNow ? null : await currentPartnerUser();
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/logo.png" alt="Linkin’ Jam logo" width={110} height={84} priority />
          <h1 className="mt-3 text-xl font-bold">
            Linkin’ <span className="text-brand">Jam</span>
          </h1>
          <p className="text-xs tracking-widest text-slate-500">{COMPANY.name.toUpperCase()}</p>
          <p className="text-xs text-brand-dark">{COMPANY.nameAm}</p>
        </div>
        {(staffNow || partnerNow) && (
          <p className="mb-4 rounded-lg bg-brand-soft p-3 text-sm">
            You are signed in as <b>{staffNow ? staffNow.name : `${partnerNow!.name} (${partnerNow!.partner.name})`}</b>.{" "}
            <Link className="font-medium text-brand-dark underline" href={staffNow ? "/" : "/portal"}>Continue</Link>, or sign in
            below with another account.
          </p>
        )}
        <form action={login} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email or username / ኢሜይል ወይም የተጠቃሚ ስም</label>
            <input className="input" id="email" name="email" type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </div>
          <div>
            <label className="label" htmlFor="password">Password / የይለፍ ቃል</label>
            <input className="input" id="password" name="password" type="password" required autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          </div>
          {error === "off" && <p className="text-sm text-red-700">This partner login is turned off. Please contact {COMPANY.name}.</p>}
          {error === "wait" && <p className="text-sm text-red-700">Too many wrong passwords. Wait 15 minutes, then try again. / ከ15 ደቂቃ በኋላ እንደገና ይሞክሩ።</p>}
          {error === "1" && (
            <p className="text-sm text-red-700">
              That username or email and password don’t match. Partners: type the username and password exactly as you received
              them, for example <span className="font-mono">k7mp-3xqa-9tre</span>.
            </p>
          )}
          <button className="btn w-full" type="submit">Sign in / ግባ</button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500">
          Partner companies: sign in with the username and password {COMPANY.name} gave you.
        </p>
      </div>
    </main>
  );
}
