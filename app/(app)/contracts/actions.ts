"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { etbToSantim } from "@/lib/money";
import { autoBook } from "@/lib/booking";
import { generateInvoice } from "@/lib/invoices";
import { autoInvoiceContract } from "@/lib/autoInvoice";

function contractData(fd: FormData) {
  const shows = ["SAT", "TUE", "THU"].filter((s) => fd.get(`show_${s}`) === "on");
  const startDate = String(fd.get("startDate"));
  let endDate = String(fd.get("endDate"));
  if (endDate < startDate) endDate = startDate;
  return {
    title: String(fd.get("title") ?? "").trim() || "Advertising contract",
    startDate,
    endDate,
    pricingModel: String(fd.get("pricingModel")),
    shows: (shows.length ? shows : ["SAT", "TUE", "THU"]).join(","),
    spotsPerWeek: Math.max(0, Number(fd.get("spotsPerWeek") || 0)),
    ratePerSpot: etbToSantim(String(fd.get("ratePerSpot") ?? "")),
    packageSpots: Math.max(0, Number(fd.get("packageSpots") || 0)),
    packagePrice: etbToSantim(String(fd.get("packagePrice") ?? "")),
    monthlyFee: etbToSantim(String(fd.get("monthlyFee") ?? "")),
    paymentTermsDays: Math.max(0, Number(fd.get("paymentTermsDays") || 15)),
    pricesIncludeVat: fd.get("pricesIncludeVat") === "on",
    productionFee: etbToSantim(String(fd.get("productionFee") ?? "")),
    sponsorPackage: ["3M", "6M", "1Y"].includes(String(fd.get("sponsorPackage"))) ? String(fd.get("sponsorPackage")) : null,
    notes: String(fd.get("notes") ?? "").trim() || null,
    benefits: String(fd.get("benefits") ?? "").trim() || null,
    terms: String(fd.get("terms") ?? "").trim() || null,
  };
}

function invoiceNote(made: number, model: string) {
  if (made > 0) return `Contract saved. ${made} invoice${made === 1 ? " was" : "s were"} created automatically as ${made === 1 ? "a draft" : "drafts"}. Check ${made === 1 ? "it" : "them"} under Invoices and press "Mark as sent".`;
  if (model === "PER_SPOT") return "Contract saved. The invoice for aired spots is created automatically at the end of each month.";
  return "Contract saved.";
}

export async function createContract(fd: FormData) {
  await requireStaff();
  const c = await db.contract.create({ data: { partnerId: String(fd.get("partnerId")), ...contractData(fd) } });
  const made = await autoInvoiceContract(c.id);
  revalidatePath("/invoices");
  redirect(`/contracts/${c.id}?msg=${encodeURIComponent(invoiceNote(made, c.pricingModel))}`);
}

export async function updateContract(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const c = await db.contract.update({ where: { id }, data: contractData(fd) });
  const made = await autoInvoiceContract(id);
  revalidatePath(`/contracts/${id}`);
  revalidatePath("/invoices");
  redirect(`/contracts/${id}?msg=${encodeURIComponent("Contract saved. " + (made ? invoiceNote(made, c.pricingModel) : ""))}`);
}

export async function deleteContract(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const invoices = await db.invoice.count({ where: { contractId: id } });
  if (invoices > 0) {
    redirect(`/contracts/${id}?err=${encodeURIComponent("This contract has invoices, so it can't be deleted.")}`);
  }
  const c = await db.contract.delete({ where: { id } });
  redirect(`/partners/${c.partnerId}`);
}

export async function autoBookAction(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const n = await autoBook(id, String(fd.get("from")), String(fd.get("to")), String(fd.get("adTitle") ?? "").trim());
  revalidatePath("/calendar");
  redirect(`/contracts/${id}?msg=${encodeURIComponent(`Booked ${n} spot${n === 1 ? "" : "s"}.`)}`);
}

export async function invoiceAction(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id"));
  const res = await generateInvoice(id, String(fd.get("periodStart")), String(fd.get("periodEnd")));
  if ("error" in res) redirect(`/contracts/${id}?err=${encodeURIComponent(res.error ?? "")}`);
  redirect(`/invoices/${res.invoice.id}`);
}
