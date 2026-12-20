"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { etbToSantim, formatEtb } from "@/lib/money";
import { todayIso } from "@/lib/dates";
import { queuePartnerMessage } from "@/lib/messages";
import { COMPANY } from "@/lib/company";

export async function markSent(fd: FormData) {
  await requireStaff();
  const inv = await db.invoice.update({
    where: { id: String(fd.get("id")) },
    data: { status: "SENT" },
    include: { partner: true },
  });
  await queuePartnerMessage(
    inv.partnerId,
    "INVOICE",
    `Hello ${inv.partner.name}, invoice ${inv.number} for ${formatEtb(inv.total)} (VAT included) is ready and due on ${inv.dueDate}. ` +
      `Questions: ${COMPANY.phones.join(" / ")}. ${COMPANY.name}.`,
  );
  revalidatePath(`/invoices/${inv.id}`);
  redirect(`/invoices/${inv.id}`);
}

export async function recordPayment(fd: FormData) {
  await requireStaff();
  const invoiceId = String(fd.get("id"));
  const amount = etbToSantim(String(fd.get("amount") ?? ""));
  if (amount > 0) {
    await db.payment.create({
      data: {
        invoiceId,
        amount,
        date: String(fd.get("date") || todayIso()),
        method: String(fd.get("method") || "BANK"),
        reference: String(fd.get("reference") ?? "").trim() || null,
      },
    });
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { payments: true } });
    const paid = inv.payments.reduce((s, p) => s + p.amount, 0);
    if (paid >= inv.total) await db.invoice.update({ where: { id: invoiceId }, data: { status: "PAID" } });
    else if (inv.status === "DRAFT") await db.invoice.update({ where: { id: invoiceId }, data: { status: "SENT" } });
  }
  revalidatePath(`/invoices/${invoiceId}`);
  redirect(`/invoices/${invoiceId}`);
}

export async function deleteInvoice(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const inv = await db.invoice.findUniqueOrThrow({ where: { id }, include: { payments: true } });
  if (inv.status !== "DRAFT" || inv.payments.length) {
    redirect(`/invoices/${id}`);
  }
  await db.$transaction([
    db.booking.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } }),
    db.invoice.delete({ where: { id } }),
  ]);
  redirect("/invoices");
}
