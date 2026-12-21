import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { destroyPartnerSession, requirePartner } from "@/lib/auth";
import { COMPANY } from "@/lib/company";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/portal", label: "Overview", am: "አጠቃላይ" },
  { href: "/portal#ads", label: "My ads", am: "ማስታወቂያዎቼ" },
  { href: "/portal#airings", label: "Airing dates", am: "የሚተላለፍበት ቀን" },
  { href: "/portal#programs", label: "Weekly programs", am: "ሳምንታዊ ፕሮግራሞች" },
  { href: "/portal#contracts", label: "Contracts", am: "ውሎች" },
  { href: "/portal#invoices", label: "Invoices", am: "ደረሰኞች" },
  { href: "/portal#updates", label: "Updates", am: "መልዕክቶች" },
  { href: "/portal/new-ad", label: "Send ad information", am: "የማስታወቂያ መረጃ ላክ" },
  { href: "/packages", label: "Sponsorship packages", am: "የስፖንሰርሺፕ ጥቅሎች" },
];

async function logout() {
  "use server";
  await destroyPartnerSession();
  redirect("/login");
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePartner();
  return (
    <div className="min-h-screen">
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 p-4">
          <Link href="/portal" className="flex items-center gap-2">
            <Image src="/logo.png" alt="" width={44} height={34} />
            <div className="leading-tight">
              <p className="font-bold">Linkin’ <span className="text-brand">Jam</span> · Partner page</p>
              <p className="text-xs text-slate-500">{user.partner.name}{user.partner.nameAm ? ` · ${user.partner.nameAm}` : ""}</p>
            </div>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-slate-500">{user.name}</span>
            <Link className="text-brand-dark hover:underline" href="/portal/password">Password</Link>
            <form action={logout}>
              <button className="text-brand-dark hover:underline">Sign out / ውጣ</button>
            </form>
          </div>
        </div>
        {!user.mustChangePassword && (
          <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="whitespace-nowrap rounded-lg px-3 py-1.5 text-sm hover:bg-brand-soft">
                {n.label}
                <span className="ml-1 hidden text-xs text-slate-500 sm:inline">{n.am}</span>
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-5xl p-4 md:p-8">
        {children}
        <footer className="no-print mt-12 border-t border-slate-200 pt-4 text-center text-xs text-slate-400">
          {COMPANY.name} · {COMPANY.phones.join(" · ")} · “{COMPANY.tagline}”
        </footer>
      </main>
    </div>
  );
}
