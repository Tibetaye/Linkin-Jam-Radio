import Image from "next/image";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createPartnerSession, createSession, currentPartnerUser, currentStaff, verifyPassword } from "@/lib/auth";
import { COMPANY } from "@/lib/company";

export const dynamic = "force-dynamic";

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const username = email.replace(/\s+/g, "");
  const password = String(formData.get("password") ?? "");
  // One sign-in page for staff and partner companies.
  const staff = await db.staff.findUnique({ where: { email } });
  if (staff && verifyPassword(password, staff.passwordHash)) {
    await createSession(staff.id);
    redirect("/");
  }
  const partnerUser = await db.partnerUser.findUnique({ where: { username } });
  if (partnerUser?.active && verifyPassword(password, partnerUser.passwordHash)) {
    await db.partnerUser.update({ where: { id: partnerUser.id }, data: { lastLoginAt: new Date() } });
    await createPartnerSession(partnerUser.id);
    redirect(partnerUser.mustChangePassword ? "/portal/password" : "/portal");
  }
  redirect("/login?error=1");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentStaff()) redirect("/");
  if (await currentPartnerUser()) redirect("/portal");
  if ((await db.staff.count()) === 0) redirect("/setup");
  const { error } = await searchParams;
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
        <form action={login} className="space-y-4">
          <div>
            <label className="label" htmlFor="email">Email or username / ኢሜይል ወይም የተጠቃሚ ስም</label>
            <input className="input" id="email" name="email" type="text" required autoComplete="username" autoCapitalize="none" />
          </div>
          <div>
            <label className="label" htmlFor="password">Password / የይለፍ ቃል</label>
            <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
          </div>
          {error && <p className="text-sm text-red-700">That username or email and password don’t match.</p>}
          <button className="btn w-full" type="submit">Sign in / ግባ</button>
        </form>
        <p className="mt-4 text-center text-xs text-slate-500">
          Partner companies: sign in with the username and password {COMPANY.name} gave you.
        </p>
      </div>
    </main>
  );
}
