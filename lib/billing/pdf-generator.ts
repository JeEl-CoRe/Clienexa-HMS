import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { amountToIndianRupeesWords } from "@/lib/billing/amount-in-words";
import {
  BILL_CATEGORY_ORDER,
  formatInrAscii,
  round2,
} from "@/lib/billing/calculations";
import type { BillDetailView } from "@/lib/services/billing";
import { readLocalStoredFile } from "@/lib/storage";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN = 34;
const CONTENT_WIDTH = A4_WIDTH - MARGIN * 2;
const BLACK = rgb(0.08, 0.08, 0.08);
const GRAY = rgb(0.35, 0.35, 0.35);
const LIGHT_BG = rgb(0.95, 0.95, 0.95);
const BORDER = rgb(0.25, 0.25, 0.25);

function safeText(input: string | null | undefined): string {
  if (!input) return "";
  // Helvetica (WinAnsi) cannot render ₹ or certain Unicode dashes/quotes
  return input
    .replaceAll("₹", "Rs. ")
    .replaceAll("—", "-")
    .replaceAll("–", "-")
    .replaceAll("→", "->")
    .replaceAll("·", "|")
    .replaceAll("’", "'")
    .replaceAll("‘", "'")
    .replaceAll("“", '"')
    .replaceAll("”", '"')
    .replace(/[^\x20-\x7E]/g, " ")
    .trim();
}

function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const datePart = d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  if (!withTime) return datePart;
  const timePart = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${datePart} ${timePart}`;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = safeText(text);
  if (!clean) return [""];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function tryEmbedAsset(
  doc: PDFDocument,
  assetUrl: string | null
): Promise<PDFImage | null> {
  if (!assetUrl) return null;
  const prefix = "/api/receptionist/bill-settings/assets/";
  if (!assetUrl.startsWith(prefix)) return null;
  const filename = assetUrl.slice(prefix.length);
  const stored = await readLocalStoredFile(filename);
  if (!stored) return null;
  try {
    if (stored.mimeType === "image/png") {
      return await doc.embedPng(stored.bytes);
    }
    if (stored.mimeType === "image/jpeg") {
      return await doc.embedJpg(stored.bytes);
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateBillPdfBytes(bill: BillDetailView): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const logoImg = await tryEmbedAsset(doc, bill.hospitalSnapshot.logoUrl);
  const sigImg = await tryEmbedAsset(doc, bill.hospitalSnapshot.signatureUrl);

  let page: PDFPage = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT - MARGIN;

  const ensureSpace = (needed: number): void => {
    if (y - needed < MARGIN + 26) {
      page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - MARGIN;
    }
  };

  const drawRight = (text: string, rightX: number, ypos: number, size: number, f = font, color = BLACK): void => {
    const clean = safeText(text);
    const w = f.widthOfTextAtSize(clean, size);
    page.drawText(clean, { x: rightX - w, y: ypos, size, font: f, color });
  };

  // Header: Logo Left | Hospital Details Right
  const headerTop = y;
  if (logoImg) {
    const maxW = 100;
    const maxH = 54;
    const scale = Math.min(maxW / logoImg.width, maxH / logoImg.height, 1);
    const drawW = logoImg.width * scale;
    const drawH = logoImg.height * scale;
    page.drawImage(logoImg, {
      x: MARGIN,
      y: headerTop - drawH,
      width: drawW,
      height: drawH,
    });
  } else {
    page.drawRectangle({
      x: MARGIN,
      y: headerTop - 44,
      width: 44,
      height: 44,
      borderColor: BORDER,
      borderWidth: 1,
    });
    page.drawText("HMS", {
      x: MARGIN + 10,
      y: headerTop - 26,
      size: 11,
      font: fontBold,
      color: BLACK,
    });
  }

  let hy = headerTop - 11;
  const hName = safeText(bill.hospitalSnapshot.hospitalName);
  page.drawText(hName, { x: MARGIN + 112, y: hy, size: 15, font: fontBold, color: BLACK });
  hy -= 13;
  for (const addrLine of wrapText(bill.hospitalSnapshot.address, font, 8.5, CONTENT_WIDTH - 112)) {
    page.drawText(addrLine, { x: MARGIN + 112, y: hy, size: 8.5, font, color: GRAY });
    hy -= 11;
  }
  const contactParts = [
    bill.hospitalSnapshot.phone ? `Ph: ${bill.hospitalSnapshot.phone}` : "",
    bill.hospitalSnapshot.email ? `Email: ${bill.hospitalSnapshot.email}` : "",
  ].filter(Boolean);
  if (contactParts.length > 0) {
    page.drawText(safeText(contactParts.join("  |  ")), {
      x: MARGIN + 112,
      y: hy,
      size: 8.5,
      font,
      color: GRAY,
    });
    hy -= 11;
  }
  const regParts = [
    bill.hospitalSnapshot.regNo ? `Reg. No.: ${bill.hospitalSnapshot.regNo}` : "",
    bill.hospitalSnapshot.gstin ? `GSTIN: ${bill.hospitalSnapshot.gstin}` : "",
  ].filter(Boolean);
  if (regParts.length > 0) {
    page.drawText(safeText(regParts.join("  |  ")), {
      x: MARGIN + 112,
      y: hy,
      size: 8.5,
      font: fontBold,
      color: BLACK,
    });
    hy -= 11;
  }

  y = Math.min(headerTop - 58, hy) - 6;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: A4_WIDTH - MARGIN, y }, thickness: 1.5, color: BLACK });
  y -= 20;

  // Title bar
  const billTitle =
    bill.status === "PAID"
      ? "HOSPITAL BILL - PAID"
      : "HOSPITAL BILL - PENDING";
  const titleW = fontBold.widthOfTextAtSize(billTitle, 13);
  page.drawRectangle({
    x: MARGIN,
    y: y - 5,
    width: CONTENT_WIDTH,
    height: 22,
    color: LIGHT_BG,
    borderColor: BORDER,
    borderWidth: 0.75,
  });
  page.drawText(billTitle, {
    x: MARGIN + (CONTENT_WIDTH - titleW) / 2,
    y: y + 2,
    size: 13,
    font: fontBold,
    color: BLACK,
  });
  y -= 18;

  // Left: Patient Details | Right: Bill & Admission Details
  const leftRows: Array<[string, string]> = [
    ["Patient UID", bill.patient.uid],
    ["Patient Name", bill.patient.name],
    [
      "Age / Gender",
      `${bill.patient.age !== null ? `${bill.patient.age} Yrs` : "-"} / ${bill.patient.gender ?? "-"}`,
    ],
    ["Address", bill.patient.address ?? "-"],
    ["Mobile", bill.patient.phone ?? "-"],
    ["Doctor", bill.doctorName ?? "-"],
  ];
  const rightRows: Array<[string, string]> =
    bill.billKind === "OT"
      ? [
          ["Bill No.", bill.billNumber],
          ["Bill Date", fmtDate(bill.paidAt ?? bill.createdAt, true)],
          ["OT Ref No.", bill.admissionNumber ?? "-"],
          ["Surgery Date", fmtDate(bill.admissionDate, true)],
          ["Care Type", bill.bedLabel ?? "Operation Theater"],
        ]
      : bill.billKind === "OPD"
        ? [
            ["Bill No.", bill.billNumber],
            ["Bill Date", fmtDate(bill.paidAt ?? bill.createdAt, true)],
            ["Visit No.", bill.admissionNumber ?? "-"],
            ["Visit Date", fmtDate(bill.admissionDate, true)],
            ["Care Type", bill.bedLabel ?? "OPD Consultation"],
          ]
        : [
            ["Bill No.", bill.billNumber],
            ["Bill Date", fmtDate(bill.paidAt ?? bill.createdAt, true)],
            ["Admission No.", bill.admissionNumber ?? "-"],
            ["Admission Date", fmtDate(bill.admissionDate, true)],
            [
              "Discharge Date",
              bill.dischargeDate ? fmtDate(bill.dischargeDate, true) : "-",
            ],
            ["Bed No.", bill.bedLabel ?? "-"],
          ];

  const colMid = MARGIN + CONTENT_WIDTH / 2;
  const infoStartY = y;
  let ly = infoStartY - 12;
  for (const [k, v] of leftRows) {
    page.drawText(`${k}:`, { x: MARGIN + 6, y: ly, size: 8.5, font: fontBold, color: BLACK });
    const lines = wrapText(v, font, 8.5, CONTENT_WIDTH / 2 - 84);
    for (const ln of lines.slice(0, 2)) {
      page.drawText(ln, { x: MARGIN + 76, y: ly, size: 8.5, font, color: BLACK });
      ly -= 11;
    }
  }
  let ry = infoStartY - 12;
  for (const [k, v] of rightRows) {
    page.drawText(`${k}:`, { x: colMid + 6, y: ry, size: 8.5, font: fontBold, color: BLACK });
    const lines = wrapText(v, font, 8.5, CONTENT_WIDTH / 2 - 88);
    for (const ln of lines.slice(0, 2)) {
      page.drawText(ln, { x: colMid + 82, y: ry, size: 8.5, font, color: BLACK });
      ry -= 11;
    }
  }
  const infoBottom = Math.min(ly, ry) - 2;
  page.drawRectangle({
    x: MARGIN,
    y: infoBottom,
    width: CONTENT_WIDTH,
    height: infoStartY - infoBottom,
    borderColor: BORDER,
    borderWidth: 0.75,
  });
  page.drawLine({
    start: { x: colMid, y: infoStartY },
    end: { x: colMid, y: infoBottom },
    thickness: 0.5,
    color: BORDER,
  });
  y = infoBottom - 14;

  // Group items by category
  const groups = BILL_CATEGORY_ORDER.map((meta) => {
    const items = bill.items.filter((i) => i.category === meta.category);
    const subtotal = round2(items.reduce((s, i) => s + i.taxableAmount, 0));
    const totalWithGst = round2(items.reduce((s, i) => s + i.totalAmount, 0));
    return { meta, items, subtotal, totalWithGst };
  }).filter((g) => g.items.length > 0);

  // Summary Table: Code | Particulars | Amount
  ensureSpace(40 + groups.length * 16);
  page.drawText("BILL SUMMARY", { x: MARGIN, y, size: 9.5, font: fontBold, color: BLACK });
  y -= 14;
  page.drawRectangle({ x: MARGIN, y: y - 4, width: CONTENT_WIDTH, height: 17, color: LIGHT_BG, borderColor: BORDER, borderWidth: 0.75 });
  page.drawText("Code", { x: MARGIN + 6, y: y + 1, size: 8.5, font: fontBold, color: BLACK });
  page.drawText("Particulars", { x: MARGIN + 64, y: y + 1, size: 8.5, font: fontBold, color: BLACK });
  drawRight("Amount (Rs.)", A4_WIDTH - MARGIN - 6, y + 1, 8.5, fontBold);
  y -= 17;

  for (const g of groups) {
    ensureSpace(18);
    page.drawText(g.meta.code, { x: MARGIN + 6, y: y + 2, size: 8.5, font, color: BLACK });
    page.drawText(safeText(g.meta.label), { x: MARGIN + 64, y: y + 2, size: 8.5, font, color: BLACK });
    drawRight(g.subtotal.toFixed(2), A4_WIDTH - MARGIN - 6, y + 2, 8.5, font);
    page.drawLine({ start: { x: MARGIN, y: y - 2 }, end: { x: A4_WIDTH - MARGIN, y: y - 2 }, thickness: 0.4, color: BORDER });
    y -= 15;
  }

  y -= 10;

  // Detail Table: Code | Date | Particulars | Rate | Qty | GST% | Amount
  ensureSpace(46);
  page.drawText("DETAILED CHARGES", { x: MARGIN, y, size: 9.5, font: fontBold, color: BLACK });
  y -= 14;

  const drawDetailHeader = (): void => {
    page.drawRectangle({ x: MARGIN, y: y - 4, width: CONTENT_WIDTH, height: 17, color: LIGHT_BG, borderColor: BORDER, borderWidth: 0.75 });
    page.drawText("Code", { x: MARGIN + 4, y: y + 1, size: 8, font: fontBold, color: BLACK });
    page.drawText("Date", { x: MARGIN + 50, y: y + 1, size: 8, font: fontBold, color: BLACK });
    page.drawText("Particulars", { x: MARGIN + 108, y: y + 1, size: 8, font: fontBold, color: BLACK });
    drawRight("Rate", MARGIN + 356, y + 1, 8, fontBold);
    drawRight("Qty", MARGIN + 394, y + 1, 8, fontBold);
    drawRight("GST%", MARGIN + 440, y + 1, 8, fontBold);
    drawRight("Amount", A4_WIDTH - MARGIN - 4, y + 1, 8, fontBold);
    y -= 17;
  };
  drawDetailHeader();

  for (const g of groups) {
    if (y - 34 < MARGIN + 26) {
      page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - MARGIN;
      drawDetailHeader();
    }
    page.drawRectangle({ x: MARGIN, y: y - 3, width: CONTENT_WIDTH, height: 14, color: LIGHT_BG });
    page.drawText(safeText(`${g.meta.code} - ${g.meta.label}`), {
      x: MARGIN + 4,
      y: y + 1,
      size: 8,
      font: fontBold,
      color: BLACK,
    });
    y -= 15;

    for (const item of g.items) {
      const descLines = wrapText(item.particulars, font, 8, 190);
      const rowH = Math.max(14, descLines.length * 10 + 4);
      if (y - rowH < MARGIN + 26) {
        page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
        y = A4_HEIGHT - MARGIN;
        drawDetailHeader();
      }
      page.drawText(safeText(item.code), { x: MARGIN + 4, y: y + 1, size: 7.5, font, color: BLACK });
      page.drawText(fmtDate(item.itemDate), { x: MARGIN + 50, y: y + 1, size: 7.5, font, color: BLACK });
      let dy = y + 1;
      for (const ln of descLines) {
        page.drawText(ln, { x: MARGIN + 108, y: dy, size: 8, font, color: BLACK });
        dy -= 10;
      }
      drawRight(item.rate.toFixed(2), MARGIN + 356, y + 1, 8);
      drawRight(String(item.qty), MARGIN + 394, y + 1, 8);
      drawRight(`${item.gstRate}%`, MARGIN + 440, y + 1, 8);
      drawRight(item.taxableAmount.toFixed(2), A4_WIDTH - MARGIN - 4, y + 1, 8);
      page.drawLine({
        start: { x: MARGIN, y: y - rowH + 11 },
        end: { x: A4_WIDTH - MARGIN, y: y - rowH + 11 },
        thickness: 0.3,
        color: GRAY,
      });
      y -= rowH;
    }

    ensureSpace(16);
    page.drawText(`Subtotal - ${safeText(g.meta.label)}`, {
      x: MARGIN + 108,
      y: y + 1,
      size: 8,
      font: fontBold,
      color: BLACK,
    });
    drawRight(g.subtotal.toFixed(2), A4_WIDTH - MARGIN - 4, y + 1, 8, fontBold);
    page.drawLine({
      start: { x: MARGIN, y: y - 3 },
      end: { x: A4_WIDTH - MARGIN, y: y - 3 },
      thickness: 0.5,
      color: BORDER,
    });
    y -= 16;
  }

  // Totals Block (Right) + Amount in Words & Payments (Left)
  ensureSpace(145);
  y -= 6;
  const totalsTop = y;
  const rightBoxX = A4_WIDTH - MARGIN - 220;

  // Left: Amount in words + payments
  let leftY = totalsTop - 10;
  page.drawText("Amount in Words:", { x: MARGIN, y: leftY, size: 8.5, font: fontBold, color: BLACK });
  leftY -= 12;
  for (const ln of wrapText(amountToIndianRupeesWords(bill.grandTotal), fontBold, 8.5, 290)) {
    page.drawText(ln, { x: MARGIN, y: leftY, size: 8.5, font: fontBold, color: BLACK });
    leftY -= 11;
  }

  if (bill.payments.length > 0) {
    leftY -= 8;
    page.drawText("Payments Received:", { x: MARGIN, y: leftY, size: 8.5, font: fontBold, color: BLACK });
    leftY -= 11;
    for (const p of bill.payments) {
      page.drawText(
        safeText(
          `${fmtDate(p.paidAt)} | ${p.mode}${p.isAdvance ? " (Adv)" : ""}${p.isPharmacyPayment ? " (Paid at Pharmacy)" : ""}${p.sourceRef?.startsWith("auto:docpay:") ? " (1st Consultancy Paid)" : ""} | ${formatInrAscii(p.amount)}${p.referenceNo ? ` | Ref: ${p.referenceNo}` : ""}`
        ),
        { x: MARGIN, y: leftY, size: 7.5, font, color: GRAY }
      );
      leftY -= 10;
    }
  }

  // Right: Totals Table
  const totalLines: Array<[string, string, boolean]> = [
    ["Subtotal", formatInrAscii(bill.subtotalAmount), false],
    [
      bill.discountType === "PERCENT"
        ? `Discount (${bill.discountValue}%)`
        : "Discount",
      `- ${formatInrAscii(bill.discountAmount)}`,
      false,
    ],
    ["Taxable Amount", formatInrAscii(bill.taxableAmount), false],
    ["CGST", formatInrAscii(bill.cgstTotal), false],
    ["SGST", formatInrAscii(bill.sgstTotal), false],
    ["Round Off", formatInrAscii(bill.roundOffAmount), false],
    ["Grand Total", formatInrAscii(bill.grandTotal), true],
    ["Advance Paid", formatInrAscii(bill.advancePaid), false],
    ...(bill.pharmacyPaid > 0
      ? ([["Paid at Pharmacy", formatInrAscii(bill.pharmacyPaid), false]] as Array<
          [string, string, boolean]
        >)
      : []),
    ["Total Paid", formatInrAscii(bill.paidAmount), false],
    ["Balance Due", formatInrAscii(bill.balanceAmount), true],
  ];

  let ty = totalsTop - 10;
  for (const [label, val, bold] of totalLines) {
    const f = bold ? fontBold : font;
    if (bold) {
      page.drawRectangle({
        x: rightBoxX,
        y: ty - 3,
        width: 220,
        height: 14,
        color: LIGHT_BG,
      });
    }
    page.drawText(label, { x: rightBoxX + 6, y: ty, size: bold ? 9 : 8.5, font: f, color: BLACK });
    drawRight(val, A4_WIDTH - MARGIN - 6, ty, bold ? 9 : 8.5, f, BLACK);
    ty -= 13.5;
  }
  page.drawRectangle({
    x: rightBoxX,
    y: ty + 8,
    width: 220,
    height: totalsTop - (ty + 8),
    borderColor: BORDER,
    borderWidth: 0.75,
  });

  y = Math.min(leftY, ty) - 12;

  // Footer: Bank/UPI, Terms, Authorised Signature
  ensureSpace(95);
  page.drawLine({ start: { x: MARGIN, y }, end: { x: A4_WIDTH - MARGIN, y }, thickness: 0.75, color: BORDER });
  y -= 14;
  const footTop = y;

  let fy = footTop;
  const bankLines = [
    bill.hospitalSnapshot.bankName ? `Bank: ${bill.hospitalSnapshot.bankName}` : "",
    bill.hospitalSnapshot.bankAccountName ? `A/c Name: ${bill.hospitalSnapshot.bankAccountName}` : "",
    bill.hospitalSnapshot.bankAccountNo ? `A/c No.: ${bill.hospitalSnapshot.bankAccountNo}` : "",
    bill.hospitalSnapshot.bankIfsc ? `IFSC: ${bill.hospitalSnapshot.bankIfsc}` : "",
    bill.hospitalSnapshot.upiId ? `UPI ID: ${bill.hospitalSnapshot.upiId}` : "",
  ].filter(Boolean);

  if (bankLines.length > 0) {
    page.drawText("Bank / UPI Details:", { x: MARGIN, y: fy, size: 8, font: fontBold, color: BLACK });
    fy -= 11;
    for (const ln of bankLines) {
      page.drawText(safeText(ln), { x: MARGIN, y: fy, size: 7.5, font, color: GRAY });
      fy -= 10;
    }
  }

  if (bill.hospitalSnapshot.terms) {
    fy -= 4;
    page.drawText("Terms & Conditions:", { x: MARGIN, y: fy, size: 8, font: fontBold, color: BLACK });
    fy -= 10;
    for (const rawTerm of bill.hospitalSnapshot.terms.split("\n")) {
      for (const ln of wrapText(rawTerm, font, 7, 340)) {
        page.drawText(ln, { x: MARGIN, y: fy, size: 7, font, color: GRAY });
        fy -= 9;
      }
    }
  }

  // Authorised signature (right)
  const sigRight = A4_WIDTH - MARGIN;
  if (sigImg) {
    const scale = Math.min(110 / sigImg.width, 38 / sigImg.height, 1);
    const sw = sigImg.width * scale;
    const sh = sigImg.height * scale;
    page.drawImage(sigImg, {
      x: sigRight - sw - 6,
      y: footTop - sh - 6,
      width: sw,
      height: sh,
    });
  }
  const sigLineY = footTop - 50;
  page.drawLine({
    start: { x: sigRight - 140, y: sigLineY },
    end: { x: sigRight, y: sigLineY },
    thickness: 0.6,
    color: BLACK,
  });
  drawRight("Authorised Signatory", sigRight, sigLineY - 11, 8, fontBold);
  drawRight(bill.hospitalSnapshot.hospitalName, sigRight, sigLineY - 21, 7.5, font, GRAY);

  if (bill.hospitalSnapshot.footerNote) {
    const noteY = Math.min(fy, sigLineY - 34) - 8;
    const noteText = safeText(bill.hospitalSnapshot.footerNote);
    const nw = font.widthOfTextAtSize(noteText, 7.5);
    page.drawText(noteText, {
      x: Math.max(MARGIN, MARGIN + (CONTENT_WIDTH - nw) / 2),
      y: Math.max(MARGIN - 8, noteY),
      size: 7.5,
      font,
      color: GRAY,
    });
  }

  return doc.save();
}
