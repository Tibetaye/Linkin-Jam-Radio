import Link from "next/link";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/appUrl";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { NewPartnerLogin, ResetPartnerPassword } from "../partners/PartnerLogins";
import { togglePartnerLogin } from "../partners/loginActions";
import { requireStaff } from "@/lib/auth";

// One place to create and manage the usernames and passwords partners use to sign in.
export default async function PartnerLoginsPage() {
  await requireStaff();
  const siteUrl = await appUrl();
  const partners = await db.partner.findMany({ orderBy: { name: "asc" }, include: { users: { orderBy: { createdAt: "asc" } } } });
  return (
    <div className="max-w-4xl space-y-4">
      <PageHeader
        title="Partner logins"
        am="የአጋሮች መግቢያ"
        action={<Link className="btn-ghost" href="/partners/new">+ Add a partner company</Link>}
      />
      <p className="text-sm text-slate-600">
        Press <b>Create username and password</b> next to a company. Copy the details or send them by WhatsApp: the password is
        shown only once. The partner signs in at {siteUrl}/login and chooses their own password the first time.
      </p>
      {partners.length === 0 ? (
        <Empty>
          No partner companies yet. <Link className="text-brand-dark underline" href="/partners/new">Add a partner company</Link> first,
          then come back here.
        </Empty>
      ) : (
        partners.map((p) => (
          <section key={p.id} className="card">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <Link className="font-semibold hover:underline" href={`/partners/${p.id}`}>{p.name}</Link>
              {p.users.length === 0 && <Badge>No login yet</Badge>}
            </div>
            {p.users.length > 0 && (
              <ul className="mb-3 space-y-2 text-sm">
                {p.users.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 p-2">
                    <span>
                      <b className="font-mono">{u.username}</b> · {u.name}
                      <span className="block text-xs text-slate-500">
                        {u.lastLoginAt ? `last signed in ${u.lastLoginAt.toISOString().slice(0, 10)}` : "has not signed in yet"}
                      </span>
                    </span>
                    <span className="flex items-start gap-2">
                      <form action={togglePartnerLogin}>
                        <input type="hidden" name="id" value={u.id} />
                        <button className="text-xs"><Badge tone={u.active ? "green" : "red"}>{u.active ? "on, turn off" : "off, turn on"}</Badge></button>
                      </form>
                      <ResetPartnerPassword id={u.id} partnerName={p.name} siteUrl={siteUrl} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <NewPartnerLogin partnerId={p.id} partnerName={p.name} siteUrl={siteUrl} />
          </section>
        ))
      )}
    </div>
  );
}
