"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; am: string };
type Entry = Item | { label: string; am: string; children: Item[] };

// Staff menu. Grouped buttons open their first page and show tabs for the rest.
export const NAV: Entry[] = [
  { href: "/", label: "Dashboard", am: "ዳሽቦርድ" },
  {
    label: "Program & ads",
    am: "ፕሮግራምና ማስታወቂያ",
    children: [
      { href: "/calendar", label: "Ad calendar", am: "የማስታወቂያ ቀን መቁጠሪያ" },
      { href: "/program", label: "Weekly programs", am: "የሳምንቱ ፕሮግራሞች" },
      { href: "/ads", label: "Ad studio", am: "የማስታወቂያ ስቱዲዮ" },
    ],
  },
  {
    label: "Partners",
    am: "አጋሮች",
    children: [
      { href: "/partners", label: "Partners", am: "አጋሮች" },
      { href: "/partner-logins", label: "Partner logins", am: "የአጋሮች መግቢያ" },
    ],
  },
  { href: "/contracts", label: "Contracts", am: "ውሎች" },
  { href: "/invoices", label: "Invoices", am: "ደረሰኞች" },
  { href: "/messages", label: "Messages", am: "መልዕክቶች" },
  { href: "/letters", label: "Letters", am: "ደብዳቤዎች" },
  { href: "/packages", label: "Sponsorship packages", am: "የስፖንሰርሺፕ ጥቅሎች" },
  { href: "/staff", label: "Staff", am: "ሰራተኞች" },
];

const isOn = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

export function SideNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible">
      {NAV.map((n) => {
        const href = "children" in n ? n.children[0].href : n.href;
        const on = "children" in n ? n.children.some((c) => isOn(path, c.href)) : isOn(path, n.href);
        return (
          <Link
            key={n.label}
            href={href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-brand-soft ${on ? "bg-brand-soft" : ""}`}
          >
            <span className="block font-medium">{n.label}</span>
            <span className="hidden text-xs text-slate-500 md:block">
              {n.am}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

// Tabs at the top of a page that belongs to a group.
export function GroupTabs() {
  const path = usePathname();
  const group = NAV.find((n) => "children" in n && n.children.some((c) => isOn(path, c.href)));
  if (!group || !("children" in group)) return null;
  return (
    <div className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {group.children.map((c) => {
        const on = isOn(path, c.href);
        return (
          <Link
            key={c.href}
            href={c.href}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${on ? "border-brand text-brand-dark" : "border-transparent text-slate-600 hover:text-ink"}`}
          >
            {c.label}
            <span className="ml-1 hidden text-xs text-slate-500 sm:inline">{c.am}</span>
          </Link>
        );
      })}
    </div>
  );
}
