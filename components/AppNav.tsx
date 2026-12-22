"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; am: string };
type Section = { key: string; label: string; short: string; am: string; icon: string; children: Item[] };

// Six task-based sections. Each opens its first page; tabs at the top of the page switch within it.
export const SECTIONS: Section[] = [
  {
    key: "home", label: "Home", short: "Home", am: "መነሻ", icon: "home",
    children: [{ href: "/", label: "Home", am: "መነሻ" }],
  },
  {
    key: "program", label: "Program & ads", short: "Program", am: "ፕሮግራምና ማስታወቂያ", icon: "mic",
    children: [
      { href: "/calendar", label: "Ad calendar", am: "የማስታወቂያ ቀን መቁጠሪያ" },
      { href: "/program", label: "Weekly programs", am: "የሳምንቱ ፕሮግራሞች" },
      { href: "/ads", label: "Ad studio", am: "የማስታወቂያ ስቱዲዮ" },
    ],
  },
  {
    key: "partners", label: "Partners", short: "Partners", am: "አጋሮች", icon: "users",
    children: [
      { href: "/partners", label: "Partners", am: "አጋሮች" },
      { href: "/partner-logins", label: "Partner logins", am: "የአጋሮች መግቢያ" },
    ],
  },
  {
    key: "sales", label: "Sales & billing", short: "Sales", am: "ሽያጭና ክፍያ", icon: "receipt",
    children: [
      { href: "/sponsorship", label: "Sponsorship packages", am: "የስፖንሰርሺፕ ጥቅሎች" },
      { href: "/contracts", label: "Contracts", am: "ውሎች" },
      { href: "/invoices", label: "Invoices", am: "ደረሰኞች" },
    ],
  },
  {
    key: "messages", label: "Messages & letters", short: "Messages", am: "መልዕክትና ደብዳቤ", icon: "mail",
    children: [
      { href: "/messages", label: "Messages", am: "መልዕክቶች" },
      { href: "/letters", label: "Letters", am: "ደብዳቤዎች" },
    ],
  },
  {
    key: "team", label: "Team", short: "Team", am: "ቡድን", icon: "team",
    children: [
      { href: "/staff", label: "Team", am: "ቡድን" },
      { href: "/backup", label: "Backup", am: "መጠባበቂያ ቅጂ" },
    ],
  },
];

const ICONS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  mic: "M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0v1H2zm15.5-9a3.5 3.5 0 1 0-1.4-6.7A6 6 0 0 1 16 10.2a3.5 3.5 0 0 0 1.5.8ZM18 14.2A8.9 8.9 0 0 1 20.9 21H23v-1a5.5 5.5 0 0 0-5-5.5z",
  receipt: "M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2zm3 5v2h8V7zm0 4v2h8v-2zm0 4v2h5v-2z",
  team: "M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5zm0 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm0 13c-1.9-.8-3.5-2.2-4.4-4 .9-1.4 2.6-2.3 4.4-2.3s3.5.9 4.4 2.3c-.9 1.8-2.5 3.2-4.4 4Z",
  mail: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1 2.4V17h16V7.4l-8 5.2z",
};

function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} fill-current`} aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

const isOn = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
const sectionOf = (path: string) => SECTIONS.find((s) => s.children.some((c) => isOn(path, c.href)));

// Computer: menu down the left side.
export function SideNav() {
  const active = sectionOf(usePathname());
  return (
    <nav className="hidden flex-col gap-1 px-2 md:flex" aria-label="Main menu">
      {SECTIONS.map((s) => {
        const on = active?.key === s.key;
        return (
          <Link
            key={s.key}
            href={s.children[0].href}
            aria-current={on ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm hover:bg-brand-soft ${on ? "bg-brand-soft text-brand-dark" : "text-ink"}`}
          >
            <Icon name={s.icon} />
            <span>
              <span className="block font-medium">{s.label}</span>
              <span className="block text-xs text-slate-500">{s.am}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

// Phone: the same six sections in a bar at the bottom, within reach of the thumb.
export function BottomNav() {
  const active = sectionOf(usePathname());
  return (
    <nav
      className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      aria-label="Main menu"
    >
      {SECTIONS.map((s) => {
        const on = active?.key === s.key;
        return (
          <Link
            key={s.key}
            href={s.children[0].href}
            aria-current={on ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${on ? "text-brand-dark" : "text-slate-500"}`}
          >
            <span className={`rounded-full px-3 py-1 ${on ? "bg-brand-soft" : ""}`}><Icon name={s.icon} /></span>
            {s.short}
          </Link>
        );
      })}
    </nav>
  );
}

// Tabs at the top of a page whose section has more than one page.
export function GroupTabs() {
  const path = usePathname();
  const section = sectionOf(path);
  if (!section || section.children.length < 2) return null;
  return (
    <div className="no-print -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 md:mx-0 md:px-0">
      {section.children.map((c) => {
        const on = isOn(path, c.href);
        return (
          <Link
            key={c.href}
            href={c.href}
            aria-current={on ? "page" : undefined}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium ${on ? "border-brand text-brand-dark" : "border-transparent text-slate-600 hover:text-ink"}`}
          >
            {c.label}
            <span className="ml-1 hidden text-xs text-slate-500 sm:inline">{c.am}</span>
          </Link>
        );
      })}
    </div>
  );
}
