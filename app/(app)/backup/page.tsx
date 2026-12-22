import { requireStaff } from "@/lib/auth";
import { lastBackupAt } from "@/lib/backup";
import { formatGregorian } from "@/lib/dates";
import { PageHeader } from "@/components/ui";
import { canManageTeam } from "../staff/roles";

export const dynamic = "force-dynamic";

export default async function BackupPage() {
  const me = await requireStaff();
  const last = await lastBackupAt();
  const days = last ? Math.floor((Date.now() - last.getTime()) / 864e5) : null;
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Backup" am="መጠባበቂያ ቅጂ" />
      <section className="card space-y-4">
        <p className={`rounded-lg p-3 text-sm ${days === null || days > 7 ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-700"}`}>
          {last ? `Last backup: ${formatGregorian(last.toISOString().slice(0, 10))}.` : "No backup has been downloaded yet."}
          {(days === null || days > 7) && " Download one now."}
        </p>
        <p className="text-sm text-slate-600">
          One file with everything: partners, contracts, invoices, payments, letters, programs, scripts, recordings, music and finished ads.
        </p>
        {canManageTeam(me.role) ? (
          <a className="btn inline-block" href="/api/backup" download>Download a full backup / ቅጂ አውርድ</a>
        ) : (
          <p className="text-sm">Only the owner or an admin can download a backup.</p>
        )}
        <p className="text-sm text-slate-600">
          Download one every week and keep it somewhere private, such as a USB drive or your own Google Drive. It holds
          partners’ private details, so don’t send it by WhatsApp or email.
        </p>
      </section>
    </div>
  );
}
