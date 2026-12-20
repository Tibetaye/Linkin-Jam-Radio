import { db } from "./db";

type Kind = "AIRED" | "INVOICE" | "RENEWAL" | "PACKAGE_LOW" | "APPROVAL";

// Queues a message to every contact of a partner who wants this kind of message.
// Sending is not connected yet: messages stay PENDING until WhatsApp, SMS and email
// providers are configured (phase 5 of the plan).
export async function queuePartnerMessage(partnerId: string, kind: Kind, body: string) {
  const contacts = await db.contact.findMany({ where: { partnerId } });
  const rows: { partnerId: string; channel: string; to: string; kind: string; body: string }[] = [];
  for (const c of contacts) {
    if ((kind === "AIRED" || kind === "APPROVAL") && !c.receivesAirings) continue;
    if (kind === "INVOICE" && !c.receivesInvoices) continue;
    const channels = c.channels.split(",").map((s) => s.trim());
    if (channels.includes("whatsapp") && (c.whatsapp || c.phone)) {
      rows.push({ partnerId, channel: "WHATSAPP", to: (c.whatsapp || c.phone)!, kind, body });
    }
    if (channels.includes("sms") && c.phone) {
      rows.push({ partnerId, channel: "SMS", to: c.phone, kind, body });
    }
    if (channels.includes("email") && c.email) {
      rows.push({ partnerId, channel: "EMAIL", to: c.email, kind, body });
    }
  }
  if (rows.length) await db.message.createMany({ data: rows });
  return rows.length;
}
