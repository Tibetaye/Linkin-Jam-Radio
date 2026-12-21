"use client";

import { useState } from "react";

// iPhones and iPads (and the app added to the Home Screen) often ignore window.print(),
// so there the page is turned into a real PDF file, which opens the share sheet
// (Print, Save to Files, WhatsApp, Mail…). Computers use the browser's own print dialog.
function isApple() {
  if (typeof navigator === "undefined") return false;
  const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
  return iOS || Boolean(standalone);
}

async function makePdf(root: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const width = 820; // lay the page out like a sheet of A4, not like a phone screen
  const canvas = await html2canvas(root, {
    scale: 2,
    backgroundColor: "#ffffff",
    windowWidth: width + 40,
    width,
    useCORS: true,
    onclone: (doc, el) => {
      doc.querySelectorAll<HTMLElement>(".no-print").forEach((n) => (n.style.display = "none"));
      el.style.width = `${width}px`;
      el.style.maxWidth = `${width}px`;
      el.style.padding = "24px";
      el.style.background = "#ffffff";
    },
  });
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = 210;
  const pageH = 297;
  const margin = 8;
  const imgW = pageW - margin * 2;
  const pxPerMm = canvas.width / imgW;
  const sliceH = Math.floor((pageH - margin * 2) * pxPerMm);
  for (let y = 0, page = 0; y < canvas.height; y += sliceH, page++) {
    const h = Math.min(sliceH, canvas.height - y);
    const part = document.createElement("canvas");
    part.width = canvas.width;
    part.height = h;
    part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (page > 0) pdf.addPage();
    pdf.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, imgW, h / pxPerMm);
  }
  return pdf.output("blob");
}

export function PrintButton({ label = "Print or save as PDF", fileName }: { label?: string; fileName?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setErr(null);
    if (!isApple()) {
      window.print();
      return;
    }
    const root = document.querySelector<HTMLElement>("main");
    if (!root) return window.print();
    setBusy(true);
    try {
      const name = `${(fileName ?? document.title ?? "document").replace(/[\\/:*?"<>|]+/g, " ").trim() || "document"}.pdf`;
      const blob = await makePdf(root);
      const file = new File([blob], name, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name }).catch(() => {});
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The PDF could not be made.");
    }
    setBusy(false);
  }

  return (
    <span className="no-print inline-flex flex-col">
      <button type="button" className="btn-ghost" onClick={go} disabled={busy}>
        {busy ? "Making the PDF…" : label}
      </button>
      {err && <span className="text-xs text-red-700">{err}</span>}
    </span>
  );
}
