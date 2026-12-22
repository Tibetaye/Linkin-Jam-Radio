import Image from "next/image";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { changeMyPassword } from "../(app)/staff/actions";
import { PasswordFields, PW_ERRORS } from "../(app)/staff/PasswordFields";

export const dynamic = "force-dynamic";

// First sign-in for a person whose password someone else made: they choose their own before using the app.
export default async function FirstPasswordPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const me = await requireStaff();
  if (!me.mustChangePassword) redirect("/");
  const { err } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form action={changeMyPassword} className="card w-full max-w-xl space-y-4">
        <div className="flex items-center gap-3">
          <Image src="/logo.png" alt="" width={56} height={43} />
          <div>
            <h1 className="text-lg font-bold">Choose your password</h1>
            <p className="text-sm text-brand-dark">የራስዎን የይለፍ ቃል ይምረጡ</p>
          </div>
        </div>
        <p className="rounded-lg bg-brand-soft p-3 text-sm">Welcome, {me.name}. Replace the password you were given with one only you know.</p>
        <input type="hidden" name="back" value="/password" />
        <PasswordFields />
        {err && PW_ERRORS[err] && <p className="text-sm text-red-700">{PW_ERRORS[err]}</p>}
        <button className="btn w-full">Save password and continue</button>
      </form>
    </main>
  );
}
