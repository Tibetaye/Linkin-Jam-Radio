import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { destroySession, requireStaff } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import { BottomNav, GroupTabs, SideNav } from "@/components/AppNav";
import { formatEthiopian } from "@/lib/ethiopian";
import { formatGregorian, todayIso } from "@/lib/dates";

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  if (staff.mustChangePassword) redirect("/password");
  const today = todayIso();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="no-print flex items-center justify-between border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-64 md:flex-col md:items-stretch md:justify-start md:border-b-0 md:border-r">
        <Link href="/" className="flex items-center gap-2 p-3 md:p-4">
          <Image src="/logo.png" alt="" width={44} height={34} />
          <div className="leading-tight">
            <p className="font-bold">
              Linkin’ <span className="text-brand">Jam</span>
            </p>
            <p className="text-[10px] tracking-widest text-slate-500">RADIO PROGRAM</p>
          </div>
        </Link>
        <div className="mx-4 mb-3 hidden h-0.5 w-12 bg-gold md:block" />
        <SideNav />
        {/* My password and sign-out sit with the user's name. */}
        <div className="flex items-center gap-3 px-3 text-xs text-slate-500 md:mt-auto md:block md:space-y-1 md:border-t md:border-slate-100 md:p-4">
          <div className="hidden md:block">
            <p>{formatGregorian(today, true)}</p>
            <p>{formatEthiopian(today)}</p>
          </div>
          <p className="hidden font-medium text-ink md:mt-3 md:block">{staff.name}</p>
          <Link className="text-brand-dark hover:underline md:block" href="/staff#me">My password</Link>
          <form action={logout}>
            <button className="text-brand-dark hover:underline">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="flex-1 p-4 pb-24 md:p-8">
        <GroupTabs />
        {children}
        <footer className="no-print mt-12 border-t border-slate-200 pt-4 text-center text-xs text-slate-400">
          {COMPANY.name} · “{COMPANY.tagline}”
        </footer>
      </main>
      <BottomNav />
    </div>
  );
}
