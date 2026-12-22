import { currentStaff } from "@/lib/auth";
import { unauthorized } from "@/lib/audioResponse";
import { backupStream } from "@/lib/backup";
import { todayIso } from "@/lib/dates";
import { canManageTeam } from "@/app/(app)/staff/roles";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// The whole database in one file: owner and admin only.
export async function GET() {
  const me = await currentStaff();
  if (!me || me.mustChangePassword) return unauthorized();
  if (!canManageTeam(me.role)) return new Response("Only the owner or an admin can download a backup.", { status: 403 });
  return new Response(backupStream(), {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="linkin-jam-backup-${todayIso()}.jsonl.gz"`,
      "Cache-Control": "no-store",
    },
  });
}
