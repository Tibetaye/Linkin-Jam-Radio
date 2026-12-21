import Image from "next/image";
import { redirect } from "next/navigation";
import { destroySession, requireStaff } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import { GroupTabs, SideNav } from "@/components/AppNav";
import { formatEthiopian } from "@/lib/ethiopian";
import { formatGregorian, todayIso } from "@/lib/dates";


async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const today = todayIso();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="no-print border-b border-slate-200 bg-white md:w-60 md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 p-4">
          <Image src="/logo.png" alt="" width={48} height={37} />
          <div className="leading-tight">
            <p className="font-bold">
              Linkin’ <span className="text-brand">Jam</span>
            </p>
            <p className="text-[10px] tracking-widest text-slate-500">RADIO PROGRAM</p>
          </div>
        </div>
        <div className="mx-4 mb-3 h-0.5 w-12 bg-gold" />
        <SideNav />
        <div className="hidden p-4 text-xs text-slate-500 md:block">
          <p>{formatGregorian(today, true)}</p>
          <p>{formatEthiopian(today)}</p>
          <p className="mt-3 font-medium text-ink">{staff.name}</p>
          <form action={logout}>
            <button className="mt-1 text-brand-dark hover:underline">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8">
        <GroupTabs />
        {children}
        <footer className="no-print mt-12 border-t border-slate-200 pt-4 text-center text-xs text-slate-400">
          {COMPANY.name} · “{COMPANY.tagline}”
        </footer>
      </main>
    </div>
  );
}
