import Image from "next/image";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

// First-run page: creates the first admin login. It only works while no staff exist.
async function createAdmin(formData: FormData) {
  "use server";
  if ((await db.staff.count()) > 0) redirect("/login");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || password.length < 8) redirect("/setup?error=1");
  const staff = await db.staff.create({
    data: {
      name: String(formData.get("name") ?? "").trim() || "Admin",
      email,
      role: "ADMIN",
      passwordHash: hashPassword(password),
    },
  });
  await createSession(staff.id);
  redirect("/");
}

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if ((await db.staff.count()) > 0) redirect("/login");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/logo.png" alt="Linkin’ Jam logo" width={110} height={84} priority />
          <h1 className="mt-3 text-xl font-bold">Set up the admin login</h1>
          <p className="text-sm text-slate-600">This page works only once, before any staff exist.</p>
        </div>
        <form action={createAdmin} className="space-y-4">
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input className="input" id="name" name="name" required />
          </div>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Password (8 or more characters)</label>
            <input className="input" id="password" name="password" type="password" minLength={8} required />
          </div>
          {error && <p className="text-sm text-red-700">Enter an email and a password of at least 8 characters.</p>}
          <button className="btn w-full" type="submit">Create admin and sign in</button>
        </form>
      </div>
    </main>
  );
}
