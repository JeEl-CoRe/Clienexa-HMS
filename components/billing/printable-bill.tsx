"use client";

import * as React from "react";
import { amountToIndianRupeesWords } from "@/lib/billing/amount-in-words";
import {
  BILL_CATEGORY_ORDER,
  formatInr,
  round2,
} from "@/lib/billing/calculations";
import type { BillDetailView } from "@/lib/services/billing";

interface PrintableBillProps {
  bill: BillDetailView;
  compactPreview?: boolean;
}

function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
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
  return `${datePart}, ${timePart}`;
}

export function PrintableBill({
  bill,
  compactPreview = false,
}: PrintableBillProps): React.JSX.Element {
  const groups = React.useMemo(
    () =>
      BILL_CATEGORY_ORDER.map((meta) => {
        const items = bill.items.filter((i) => i.category === meta.category);
        const subtotal = round2(items.reduce((s, i) => s + i.taxableAmount, 0));
        return { meta, items, subtotal };
      }).filter((g) => g.items.length > 0),
    [bill.items]
  );

  const titleText =
    bill.status === "PAID" ? "HOSPITAL BILL — PAID" : "HOSPITAL BILL — PENDING";

  return (
    <article
      className={`a4-bill-sheet mx-auto bg-white text-black border border-neutral-800 ${
        compactPreview
          ? "p-5 text-[11px] leading-snug"
          : "max-w-[210mm] p-7 text-xs leading-relaxed shadow-lg"
      }`}
    >
      {/* Header: Logo Left | Hospital Info Right */}
      <header className="flex items-start justify-between gap-4 border-b-2 border-black pb-3">
        <div className="shrink-0">
          {bill.hospitalSnapshot.logoUrl ? (
            // Dynamic hospital-uploaded logo served from authenticated endpoint
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bill.hospitalSnapshot.logoUrl}
              alt={bill.hospitalSnapshot.hospitalName}
              className={
                compactPreview
                  ? "max-h-12 max-w-28 object-contain"
                  : "max-h-16 max-w-36 object-contain"
              }
            />
          ) : (
            <div
              className={`flex items-center justify-center border border-black font-bold tracking-widest ${
                compactPreview ? "size-12 text-xs" : "size-16 text-sm"
              }`}
            >
              HMS
            </div>
          )}
        </div>

        <div className="flex-1 text-right">
          <h2
            className={`font-bold uppercase tracking-wide text-black ${
              compactPreview ? "text-base" : "text-xl"
            }`}
          >
            {bill.hospitalSnapshot.hospitalName}
          </h2>
          <p className="text-neutral-700">{bill.hospitalSnapshot.address}</p>
          <p className="text-neutral-700">
            {bill.hospitalSnapshot.phone ? `Ph: ${bill.hospitalSnapshot.phone}` : ""}
            {bill.hospitalSnapshot.phone && bill.hospitalSnapshot.email ? "  |  " : ""}
            {bill.hospitalSnapshot.email ? `Email: ${bill.hospitalSnapshot.email}` : ""}
          </p>
          {(bill.hospitalSnapshot.regNo || bill.hospitalSnapshot.gstin) && (
            <p className="font-semibold text-black">
              {bill.hospitalSnapshot.regNo ? `Reg. No.: ${bill.hospitalSnapshot.regNo}` : ""}
              {bill.hospitalSnapshot.regNo && bill.hospitalSnapshot.gstin ? "  |  " : ""}
              {bill.hospitalSnapshot.gstin ? `GSTIN: ${bill.hospitalSnapshot.gstin}` : ""}
            </p>
          )}
        </div>
      </header>

      {/* Bill Title Banner */}
      <div className="my-3 border border-neutral-800 bg-neutral-100 py-1.5 text-center">
        <p
          className={`font-bold tracking-[0.2em] uppercase text-black ${
            compactPreview ? "text-xs" : "text-sm"
          }`}
        >
          {titleText}
        </p>
      </div>

      {/* Patient Details (Left) | Bill & Admission Details (Right) */}
      <section className="grid grid-cols-2 border border-neutral-800">
        <div className="space-y-0.5 border-r border-neutral-800 p-2.5">
          <p>
            <span className="font-bold">Patient UID:</span>{" "}
            <span className="font-mono">{bill.patient.uid}</span>
          </p>
          <p>
            <span className="font-bold">Name:</span> {bill.patient.name}
          </p>
          <p>
            <span className="font-bold">Age / Gender:</span>{" "}
            {bill.patient.age !== null ? `${bill.patient.age} Yrs` : "—"} /{" "}
            {bill.patient.gender ?? "—"}
          </p>
          <p>
            <span className="font-bold">Address:</span>{" "}
            {bill.patient.address ?? "—"}
          </p>
          <p>
            <span className="font-bold">Mobile:</span>{" "}
            <span className="font-mono">{bill.patient.phone ?? "—"}</span>
          </p>
          <p>
            <span className="font-bold">Doctor:</span> {bill.doctorName ?? "—"}
          </p>
        </div>

        <div className="space-y-0.5 p-2.5">
          <p>
            <span className="font-bold">Bill No.:</span>{" "}
            <span className="font-mono">{bill.billNumber}</span>
          </p>
          <p>
            <span className="font-bold">Bill Date:</span>{" "}
            {fmtDate(bill.paidAt ?? bill.createdAt, true)}
          </p>
          <p>
            <span className="font-bold">
              {bill.billKind === "OT"
                ? "OT Ref No.:"
                : bill.billKind === "OPD"
                  ? "Visit No.:"
                  : "Admission No.:"}
            </span>{" "}
            <span className="font-mono">{bill.admissionNumber ?? "—"}</span>
          </p>
          <p>
            <span className="font-bold">
              {bill.billKind === "OT"
                ? "Surgery Date:"
                : bill.billKind === "OPD"
                  ? "Visit Date:"
                  : "Admission Date:"}
            </span>{" "}
            {fmtDate(bill.admissionDate, true)}
          </p>
          {bill.billKind === "IPD" && (
            <p>
              <span className="font-bold">Discharge Date:</span>{" "}
              {bill.dischargeDate
                ? fmtDate(bill.dischargeDate, true)
                : bill.bedBookingId
                  ? "Admitted"
                  : "—"}
            </p>
          )}
          <p>
            <span className="font-bold">
              {bill.billKind === "IPD" ? "Bed No.:" : "Care Type:"}
            </span>{" "}
            {bill.bedLabel ??
              (bill.billKind === "OT"
                ? "Operation Theater"
                : bill.billKind === "OPD"
                  ? "OPD Consultation"
                  : "—")}
          </p>
        </div>
      </section>

      {/* Summary Table */}
      <section className="mt-4">
        <p className="mb-1 font-bold uppercase tracking-wide text-black">
          Bill Summary
        </p>
        <table className="w-full border-collapse border border-neutral-800">
          <thead>
            <tr className="bg-neutral-100">
              <th className="w-20 border border-neutral-800 px-2 py-1 text-left font-bold">
                Code
              </th>
              <th className="border border-neutral-800 px-2 py-1 text-left font-bold">
                Particulars
              </th>
              <th className="w-32 border border-neutral-800 px-2 py-1 text-right font-bold">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td
                  colSpan={3}
                  className="border border-neutral-800 px-2 py-2 text-center text-neutral-600"
                >
                  No charges added yet.
                </td>
              </tr>
            ) : (
              groups.map((g) => (
                <tr key={g.meta.category}>
                  <td className="border border-neutral-800 px-2 py-1 font-mono">
                    {g.meta.code}
                  </td>
                  <td className="border border-neutral-800 px-2 py-1">
                    {g.meta.label}
                  </td>
                  <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                    {formatInr(g.subtotal)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* Detail Table Grouped by Category */}
      <section className="mt-4">
        <p className="mb-1 font-bold uppercase tracking-wide text-black">
          Detailed Charges
        </p>
        <table className="w-full border-collapse border border-neutral-800">
          <thead>
            <tr className="bg-neutral-100">
              <th className="w-16 border border-neutral-800 px-1.5 py-1 text-left font-bold">
                Code
              </th>
              <th className="w-20 border border-neutral-800 px-1.5 py-1 text-left font-bold">
                Date
              </th>
              <th className="border border-neutral-800 px-1.5 py-1 text-left font-bold">
                Particulars
              </th>
              <th className="w-20 border border-neutral-800 px-1.5 py-1 text-right font-bold">
                Rate
              </th>
              <th className="w-12 border border-neutral-800 px-1.5 py-1 text-right font-bold">
                Qty
              </th>
              <th className="w-14 border border-neutral-800 px-1.5 py-1 text-right font-bold">
                GST%
              </th>
              <th className="w-24 border border-neutral-800 px-1.5 py-1 text-right font-bold">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="border border-neutral-800 px-2 py-2 text-center text-neutral-600"
                >
                  No line items recorded.
                </td>
              </tr>
            ) : (
              groups.map((g) => (
                <React.Fragment key={g.meta.category}>
                  <tr className="bg-neutral-100">
                    <td
                      colSpan={7}
                      className="border border-neutral-800 px-1.5 py-1 font-bold"
                    >
                      {g.meta.code} — {g.meta.label}
                    </td>
                  </tr>
                  {g.items.map((item) => (
                    <tr key={item.id}>
                      <td className="border border-neutral-800 px-1.5 py-1 font-mono">
                        {item.code}
                      </td>
                      <td className="border border-neutral-800 px-1.5 py-1">
                        {fmtDate(item.itemDate)}
                      </td>
                      <td className="border border-neutral-800 px-1.5 py-1">
                        {item.particulars}
                      </td>
                      <td className="border border-neutral-800 px-1.5 py-1 text-right font-mono">
                        {item.rate.toFixed(2)}
                      </td>
                      <td className="border border-neutral-800 px-1.5 py-1 text-right font-mono">
                        {item.qty}
                      </td>
                      <td className="border border-neutral-800 px-1.5 py-1 text-right font-mono">
                        {item.gstRate}%
                      </td>
                      <td className="border border-neutral-800 px-1.5 py-1 text-right font-mono">
                        {item.taxableAmount.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td
                      colSpan={6}
                      className="border border-neutral-800 px-1.5 py-1 text-right"
                    >
                      Subtotal — {g.meta.label}
                    </td>
                    <td className="border border-neutral-800 px-1.5 py-1 text-right font-mono">
                      {g.subtotal.toFixed(2)}
                    </td>
                  </tr>
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* Bottom Totals (Right) + Amount in Words & Payments (Left) */}
      <section className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="space-y-2 sm:col-span-7">
          <div className="border border-neutral-800 p-2.5">
            <p className="font-bold uppercase tracking-wide text-black">
              Amount in Words
            </p>
            <p className="mt-0.5 font-semibold text-black">
              {amountToIndianRupeesWords(bill.grandTotal)}
            </p>
          </div>

          {bill.payments.length > 0 && (
            <div className="border border-neutral-800 p-2.5">
              <p className="mb-1 font-bold uppercase tracking-wide text-black">
                Payment Details
              </p>
              <div className="space-y-0.5">
                {bill.payments.map((p) => (
                  <p key={p.id} className="font-mono text-[11px] text-neutral-800">
                    {fmtDate(p.paidAt)} · {p.mode}
                    {p.isAdvance ? " (Advance)" : ""}
                    {p.isPharmacyPayment ? " (Paid at Pharmacy)" : ""}
                    {p.sourceRef?.startsWith("auto:docpay:")
                      ? " (1st Consultancy Paid)"
                      : ""}{" "}
                    · {formatInr(p.amount)}
                    {p.referenceNo ? ` · Ref: ${p.referenceNo}` : ""}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sm:col-span-5">
          <table className="w-full border-collapse border border-neutral-800">
            <tbody>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">Subtotal</td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.subtotalAmount)}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">
                  Discount
                  {bill.discountType === "PERCENT"
                    ? ` (${bill.discountValue}%)`
                    : ""}
                </td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  - {formatInr(bill.discountAmount)}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">
                  Taxable Amount
                </td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.taxableAmount)}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">CGST</td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.cgstTotal)}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">SGST</td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.sgstTotal)}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">
                  Round Off
                </td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.roundOffAmount)}
                </td>
              </tr>
              <tr className="bg-neutral-100 font-bold">
                <td className="border border-neutral-800 px-2 py-1.5">
                  Grand Total
                </td>
                <td className="border border-neutral-800 px-2 py-1.5 text-right font-mono">
                  {formatInr(bill.grandTotal)}
                </td>
              </tr>
              <tr>
                <td className="border border-neutral-800 px-2 py-1">
                  Advance Paid
                </td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.advancePaid)}
                </td>
              </tr>
              {bill.pharmacyPaid > 0 && (
                <tr>
                  <td className="border border-neutral-800 px-2 py-1">
                    Paid at Pharmacy
                  </td>
                  <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                    {formatInr(bill.pharmacyPaid)}
                  </td>
                </tr>
              )}
              <tr>
                <td className="border border-neutral-800 px-2 py-1">
                  Total Paid
                </td>
                <td className="border border-neutral-800 px-2 py-1 text-right font-mono">
                  {formatInr(bill.paidAmount)}
                </td>
              </tr>
              <tr className="bg-neutral-100 font-bold">
                <td className="border border-neutral-800 px-2 py-1.5">
                  Balance Due
                </td>
                <td className="border border-neutral-800 px-2 py-1.5 text-right font-mono">
                  {formatInr(bill.balanceAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Footer: Bank / UPI, Terms & Authorised Signature */}
      <footer className="mt-5 grid grid-cols-1 gap-4 border-t border-neutral-800 pt-3 sm:grid-cols-12">
        <div className="space-y-2 sm:col-span-8">
          {(bill.hospitalSnapshot.bankName ||
            bill.hospitalSnapshot.bankAccountNo ||
            bill.hospitalSnapshot.upiId) && (
            <div>
              <p className="font-bold uppercase text-black">
                Bank / UPI Details
              </p>
              <div className="text-[11px] text-neutral-800">
                {bill.hospitalSnapshot.bankName && (
                  <span>Bank: {bill.hospitalSnapshot.bankName} </span>
                )}
                {bill.hospitalSnapshot.bankAccountName && (
                  <span>| A/c Name: {bill.hospitalSnapshot.bankAccountName} </span>
                )}
                {bill.hospitalSnapshot.bankAccountNo && (
                  <span className="font-mono">
                    | A/c No.: {bill.hospitalSnapshot.bankAccountNo}{" "}
                  </span>
                )}
                {bill.hospitalSnapshot.bankIfsc && (
                  <span className="font-mono">
                    | IFSC: {bill.hospitalSnapshot.bankIfsc}{" "}
                  </span>
                )}
                {bill.hospitalSnapshot.upiId && (
                  <span className="font-mono">
                    | UPI: {bill.hospitalSnapshot.upiId}
                  </span>
                )}
              </div>
            </div>
          )}

          {bill.hospitalSnapshot.terms && (
            <div>
              <p className="font-bold uppercase text-black">
                Terms &amp; Conditions
              </p>
              <div className="whitespace-pre-line text-[11px] text-neutral-700">
                {bill.hospitalSnapshot.terms}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col items-end justify-end sm:col-span-4">
          {bill.hospitalSnapshot.signatureUrl && (
            // Dynamic hospital-uploaded signature served from authenticated endpoint
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bill.hospitalSnapshot.signatureUrl}
              alt="Authorised Signature"
              className="mb-1 max-h-12 max-w-36 object-contain"
            />
          )}
          <div className="w-40 border-t border-black pt-1 text-right">
            <p className="font-bold text-black">Authorised Signatory</p>
            <p className="text-[11px] text-neutral-700">
              {bill.hospitalSnapshot.hospitalName}
            </p>
          </div>
        </div>
      </footer>

      {bill.hospitalSnapshot.footerNote && (
        <p className="mt-3 border-t border-dashed border-neutral-500 pt-2 text-center text-[11px] text-neutral-700">
          {bill.hospitalSnapshot.footerNote}
        </p>
      )}
    </article>
  );
}
