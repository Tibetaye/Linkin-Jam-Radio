import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hashPassword, requireStaff } from "@/lib/auth";
import { Badge, PageHeader } from "@/components/ui";

const ROLES = ["ADMIN", "PRODUCER", "SALES", "FINANCE"];

async function addStaff(fd: FormData) {
  "use server";
  const me = await requireStaff();
  if (me.role !== "ADMIN") redirect("/staff?err=Only+an+admin+can+add+staff");
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) redirect("/staff?err=Password+must+be+at+least+8+characters");
  if (await db.staff.findUnique({ where: { email } })) redirect("/staff?err=That+email+is+already+used");
  await db.staff.create({
    data: {
      name: String(fd.get("name") ?? "").trim() || email,
      email,
      role: ROLES.includes(String(fd.get("role"))) ? String(fd.get("role")) : "SALES",
      passwordHash: hashPassword(password),
    },
  });
  revalidatePath("/staff");
  redirect("/staff");
}

async function changePassword(fd: FormData) {
  "use server";
  const me = await requireStaff();
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) redirect("/staff?err=Password+must+be+at+least+8+characters");
  await db.staff.update({ where: { id: me.id }, data: { passwordHash: hashPassword(password) } });
  redirect("/staff?ok=1");
}

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireStaff();
  const { err, ok } = await searchParams;
  const staff = await db.staff.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Staff" am="ሰራተኞች" />
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}
      {ok && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">Password changed.</p>}
      <section className="card">
        <table className="table">
          <tbody>
            {staff.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.name}</td>
                <td>{s.email}</td>
                <td><Badge tone={s.role === "ADMIN" ? "brand" : "slate"}>{s.role.toLowerCase()}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {me.role === "ADMIN" && (
        <form action={addStaff} className="card grid gap-3 sm:grid-cols-2">
          <h2 className="font-semibold sm:col-span-2">Add a staff member</h2>
          <input className="input" name="name" placeholder="Name" required />
          <input className="input" name="email" type="email" placeholder="Email" required />
          <select className="input" name="role" defaultValue="SALES">
            {ROLES.map((r) => <option key={r} value={r}>{r.toLowerCase()}</option>)}
          </select>
          <input className="input" name="password" type="password" placeholder="Starting password (8+ characters)" required />
          <button className="btn sm:col-span-2">Add staff member</button>
        </form>
      )}
      <form action={changePassword} className="card flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <label className="label">Change my password</label>
          <input className="input" name="password" type="password" placeholder="New password" required />
        </div>
        <button className="btn-ghost">Update</button>
      </form>
    </div>
  );
}
