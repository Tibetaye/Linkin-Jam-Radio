import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Empty, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/auth";

export default async function MessagesPage() {
  await requireStaff();
  const messages = await db.message.findMany({ include: { partner: true }, orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <div>
      <PageHeader title="Messages" am="መልዕክቶች" />
      <p className="mb-4 rounded-lg bg-brand-soft p-3 text-sm text-brand-dark">
        Messages are created automatically when an ad airs, a package runs low, or an invoice is sent. They wait here
        as “pending” until WhatsApp, SMS and email sending are connected in the next phase.
      </p>
      {messages.length === 0 ? (
        <Empty>No messages yet.</Empty>
      ) : (
        <div className="card overflow-x-auto !p-0">
          <table className="table">
            <thead>
              <tr><th>When</th><th>Partner</th><th>Channel</th><th>To</th><th>Message</th><th>Status</th></tr>
            </thead>
            <tbody>
              {messages.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap text-xs">{m.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td><Link className="hover:underline" href={`/partners/${m.partnerId}`}>{m.partner.name}</Link></td>
                  <td><Badge tone="brand">{m.channel}</Badge></td>
                  <td className="text-xs">{m.to}</td>
                  <td className="max-w-md text-xs">{m.body}</td>
                  <td><Badge tone={m.status === "SENT" ? "green" : m.status === "FAILED" ? "red" : "slate"}>{m.status.toLowerCase()}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
