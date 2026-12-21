import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { destroySession, requireStaff } from "@/lib/auth";
import { COMPANY } from "@/lib/company";
import { formatEthiopian } from "@/lib/ethiopian";
import { formatGregorian, todayIso } from "@/lib/dates";

const NAV = [
  { href: "/", label: "Dashboard", am: "ዳሽቦርድ" },
  { href: "/calendar", label: "Ad calendar", am: "የማስታወቂያ ቀን መቁጠሪያ" },
  { href: "/program", label: "Weekly programs", am: "የሳምንቱ ፕሮግራሞች" },
  { href: "/ads", label: "Ad studio", am: "የማስታወቂያ ስቱዲዮ" },
  { href: "/partners", label: "Partners", am: "አጋሮች" },
  { href: "/partner-logins", label: "Partner logins", am: "የአጋሮች መግቢያ" },
  { href: "/contracts", label: "Contracts", am: "ውሎች" },
  { href: "/invoices", label: "Invoices", am: "ደረሰኞች" },
  { href: "/messages", label: "Messages", am: "መልዕክቶች" },
  { href: "/letters", label: "Letters", am: "ደብዳቤዎች" },
  { href: "/packages", label: "Sponsorship packages", am: "የስፖንሰርሺፕ ጥቅሎች" },
  { href: "/staff", label: "Staff", am: "ሰራተኞች" },
];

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
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-brand-soft">
              <span className="block font-medium">{n.label}</span>
              <span className="hidden text-xs text-slate-500 md:block">{n.am}</span>
            </Link>
          ))}
        </nav>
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
        {children}
        <footer className="no-print mt-12 border-t border-slate-200 pt-4 text-center text-xs text-slate-400">
          {COMPANY.name} · “{COMPANY.tagline}”
        </footer>
      </main>
    </div>
  );
}
