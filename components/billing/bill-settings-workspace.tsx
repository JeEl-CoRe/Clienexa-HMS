"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Loader2,
  Save,
  Settings2,
  Upload,
} from "lucide-react";
import { PrintableBill } from "@/components/billing/printable-bill";
import {
  computeBillTotals,
  computeLineAmounts,
} from "@/lib/billing/calculations";
import { normalizeExistingPhone, sanitizePhoneInput } from "@/lib/phone";
import type { BillSettingsView } from "@/lib/services/bill-settings";
import type { BillDetailView } from "@/lib/services/billing";

interface BillSettingsWorkspaceProps {
  initialSettings: BillSettingsView;
  hasBedBooking?: boolean;
  hasIcu?: boolean;
  hasOt?: boolean;
}

export function BillSettingsWorkspace({
  initialSettings,
  hasBedBooking = true,
  hasIcu = true,
  hasOt = false,
}: BillSettingsWorkspaceProps): React.JSX.Element {
  const hasAnyInpatientBeds = hasBedBooking || hasIcu;
  const [form, setForm] = React.useState<BillSettingsView>(() => ({
    ...initialSettings,
    phone: normalizeExistingPhone(initialSettings.phone),
  }));
  const [saving, setSaving] = React.useState(false);
  const [uploadingKind, setUploadingKind] = React.useState<
    "logo" | "signature" | null
  >(null);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  function setField<K extends keyof BillSettingsView>(
    key: K,
    value: BillSettingsView[K]
  ): void {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSaving(true);
    try {
      const res = await fetch("/api/receptionist/bill-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hospitalName: form.hospitalName,
          address: form.address,
          phone: form.phone,
          email: form.email,
          regNo: form.regNo,
          gstin: form.gstin,
          billPrefix: form.billPrefix,
          bankName: form.bankName,
          bankAccountName: form.bankAccountName,
          bankAccountNo: form.bankAccountNo,
          bankIfsc: form.bankIfsc,
          upiId: form.upiId,
          terms: form.terms,
          footerNote: form.footerNote,
          nursingRatePerDay: Number(form.nursingRatePerDay) || 0,
          defaultOtRate: Number(form.defaultOtRate) || 0,
          defaultLabRate: Number(form.defaultLabRate) || 0,
          defaultConsultationFee: Number(form.defaultConsultationFee) || 0,
          defaultCosmeticRate: Number(form.defaultCosmeticRate) || 0,
          defaultMedicinePrice: Number(form.defaultMedicinePrice) || 0,
          roomGstThreshold: Number(form.roomGstThreshold) || 0,
          consultationGstRate: Number(form.consultationGstRate) || 0,
          testsGstRate: Number(form.testsGstRate) || 0,
          nursingGstRate: Number(form.nursingGstRate) || 0,
          otGstRate: Number(form.otGstRate) || 0,
          icuRoomGstRate: Number(form.icuRoomGstRate) || 0,
          standardRoomGstOverThresholdRate:
            Number(form.standardRoomGstOverThresholdRate) || 0,
          inpatientPharmacyGstRate: Number(form.inpatientPharmacyGstRate) || 0,
          outpatientMedicineGstDefaultRate:
            Number(form.outpatientMedicineGstDefaultRate) || 0,
          cosmeticGstRate: Number(form.cosmeticGstRate) || 0,
        }),
      });
      const json = (await res.json()) as {
        settings?: BillSettingsView;
        error?: string;
      };
      if (!res.ok || !json.settings) {
        setError(json.error ?? "Unable to save bill settings.");
        return;
      }
      setForm(json.settings);
      setSuccessMsg(
        "Bill settings saved. New bills will use these details and GST rates; locked final bills remain unchanged."
      );
    } catch {
      setError("Network error while saving bill settings.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAssetUpload(
    kind: "logo" | "signature",
    file: File | null
  ): Promise<void> {
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setUploadingKind(kind);
    try {
      const fd = new FormData();
      fd.append("kind", kind);
      fd.append("file", file);
      const res = await fetch("/api/receptionist/bill-settings/upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        settings?: BillSettingsView;
        error?: string;
      };
      if (!res.ok || !json.settings) {
        setError(json.error ?? `Unable to upload ${kind} image.`);
        return;
      }
      setForm(json.settings);
      setSuccessMsg(
        `${kind === "logo" ? "Hospital logo" : "Authorised signature"} uploaded and updated in preview.`
      );
    } catch {
      setError(`Network error while uploading ${kind}.`);
    } finally {
      setUploadingKind(null);
    }
  }

  // Live A4 Preview Sample Bill built straight from current form edits
  const previewBill = React.useMemo<BillDetailView>(() => {
    const nowIso = new Date().toISOString();
    const roomRate = 5500;
    const roomGst =
      roomRate > Number(form.roomGstThreshold)
        ? Number(form.standardRoomGstOverThresholdRate)
        : 0;
    const items = [
      {
        id: "p1",
        category: "BED" as const,
        code: "BED-01",
        itemDate: nowIso,
        particulars: "Private Room — Bed P-301 (2 days)",
        rate: roomRate,
        qty: 2,
        ...computeLineAmounts(roomRate, 2, roomGst),
        isAutoGenerated: true,
        sourceRef: null,
        isOutpatientMedicine: false,
        pharmacyPaymentStatus: null,
        sortOrder: 1,
      },
      {
        id: "p2",
        category: "NURSING" as const,
        code: "NUR-01",
        itemDate: nowIso,
        particulars: "Inpatient Nursing Care (2 days)",
        rate: Number(form.nursingRatePerDay) || 500,
        qty: 2,
        ...computeLineAmounts(
          Number(form.nursingRatePerDay) || 500,
          2,
          Number(form.nursingGstRate) || 0
        ),
        isAutoGenerated: true,
        sourceRef: null,
        isOutpatientMedicine: false,
        pharmacyPaymentStatus: null,
        sortOrder: 2,
      },
      {
        id: "p3",
        category: "DOCTOR_FEE" as const,
        code: "DOC-01",
        itemDate: nowIso,
        particulars: "Doctor Consultation — Dr. Meera Shah",
        rate: Number(form.defaultConsultationFee) || 500,
        qty: 1,
        ...computeLineAmounts(
          Number(form.defaultConsultationFee) || 500,
          1,
          Number(form.consultationGstRate) || 0
        ),
        isAutoGenerated: true,
        sourceRef: null,
        isOutpatientMedicine: false,
        pharmacyPaymentStatus: null,
        sortOrder: 3,
      },
      {
        id: "p4",
        category: "PHARMACY" as const,
        code: "PHR-01",
        itemDate: nowIso,
        particulars: "Inpatient Medicines & Consumables",
        rate: Number(form.defaultMedicinePrice) || 120,
        qty: 4,
        ...computeLineAmounts(
          Number(form.defaultMedicinePrice) || 120,
          4,
          Number(form.inpatientPharmacyGstRate) || 0
        ),
        isAutoGenerated: true,
        sourceRef: null,
        isOutpatientMedicine: false,
        pharmacyPaymentStatus: "PAID" as const,
        sortOrder: 4,
      },
    ];
    const pharmacyTotal = items[3].totalAmount;
    const payments = [
      {
        id: "pay-1",
        amount: 5000,
        mode: "UPI" as const,
        isAdvance: true,
        isPharmacyPayment: false,
        sourceRef: null,
        referenceNo: "UPI123456",
        notes: "Admission advance",
        receivedByName: "Reception",
        paidAt: nowIso,
      },
      {
        id: "pay-2",
        amount: pharmacyTotal,
        mode: "CASH" as const,
        isAdvance: false,
        isPharmacyPayment: true,
        sourceRef: "auto:rxpay:sample",
        referenceNo: "PHARMACY-PAID",
        notes: "Paid at Hospital Pharmacy",
        receivedByName: "Hospital Pharmacy",
        paidAt: nowIso,
      },
    ];
    const totals = computeBillTotals({
      items,
      discountType: "FLAT",
      discountValue: 0,
      payments,
    });

    return {
      id: "preview",
      billNumber: `${(form.billPrefix || "INV").toUpperCase()}-2026-0001`,
      billKind: hasAnyInpatientBeds ? "IPD" : "OPD",
      status: "PAID",
      isLocked: true,
      bedBookingId: hasAnyInpatientBeds ? "sample" : null,
      appointmentId: hasAnyInpatientBeds ? null : "sample-apt",
      otBookingId: null,
      admissionNumber: hasAnyInpatientBeds
        ? "BED-2026-SAMPLE"
        : "APT-2026-SAMPLE",
      admissionDate: nowIso,
      dischargeDate: nowIso,
      bedLabel: hasAnyInpatientBeds
        ? "P-301 (Private Suites)"
        : "OPD Consultation",
      doctorName: "Dr. Meera Shah",
      ...totals,
      pharmacyPaid: pharmacyTotal,
      pharmacySummary: {
        totalBilled: pharmacyTotal,
        paidAtPharmacy: pharmacyTotal,
        dueFromPharmacy: 0,
      },
      discountType: "FLAT",
      discountValue: 0,
      notes: null,
      paidAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      patient: {
        id: "sample",
        uid: "PT-SAMPLE01",
        name: "Aarav Patel",
        age: 34,
        gender: "Male",
        address: "Navrangpura, Ahmedabad",
        phone: "+91-9876543210",
        email: "patient@mediweb.local",
      },
      hospitalSnapshot: {
        logoUrl: form.logoUrl,
        signatureUrl: form.signatureUrl,
        hospitalName: form.hospitalName || "Hospital Name",
        address: form.address || "Hospital Address",
        phone: form.phone || "Phone",
        email: form.email,
        regNo: form.regNo,
        gstin: form.gstin,
        bankName: form.bankName,
        bankAccountName: form.bankAccountName,
        bankAccountNo: form.bankAccountNo,
        bankIfsc: form.bankIfsc,
        upiId: form.upiId,
        terms: form.terms,
        footerNote: form.footerNote,
      },
      gstConfigSnapshot: {
        roomGstThreshold: Number(form.roomGstThreshold) || 5000,
        consultationGstRate: Number(form.consultationGstRate) || 0,
        testsGstRate: Number(form.testsGstRate) || 0,
        nursingGstRate: Number(form.nursingGstRate) || 0,
        otGstRate: Number(form.otGstRate) || 0,
        icuRoomGstRate: Number(form.icuRoomGstRate) || 0,
        standardRoomGstOverThresholdRate:
          Number(form.standardRoomGstOverThresholdRate) || 5,
        inpatientPharmacyGstRate: Number(form.inpatientPharmacyGstRate) || 0,
        outpatientMedicineGstDefaultRate:
          Number(form.outpatientMedicineGstDefaultRate) || 5,
        cosmeticGstRate: Number(form.cosmeticGstRate) || 18,
      },
      items,
      payments,
    };
  }, [form, hasAnyInpatientBeds]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
            <Settings2 className="size-3.5 text-[#00685F]" />
            INVOICE &amp; TAX CONFIGURATION
          </div>
          <h1 className="editorial-heading mt-1.5">Bill Settings</h1>
          <p className="text-sm text-[#475569]">
            Configure hospital header, logo, signature, bank/UPI details, service
            rates, and GST rates with live A4 preview.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/receptionist/subscription"
            className="glass-btn-secondary h-9 px-4 text-xs"
          >
            <CreditCard className="size-3.5 text-[#00685F]" />
            My Subscription
          </Link>
          <Link
            href="/receptionist/billing"
            className="glass-btn-secondary h-9 px-4 text-xs"
          >
            <ArrowLeft className="size-3.5" />
            Back to Billing
          </Link>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-4 py-3 text-xs font-bold text-[#881337]"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/85 px-4 py-3 text-xs font-bold text-[#003732]">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Settings Form */}
        <form
          onSubmit={handleSave}
          className="glass-card space-y-6 p-6 xl:col-span-6"
        >
          {/* Logo & Signature Uploads */}
          <div className="grid grid-cols-1 gap-4 border-b border-slate-200/70 pb-5 sm:grid-cols-2">
            <label className="glass-inset flex cursor-pointer flex-col items-center justify-center gap-2 p-4 text-center hover:bg-white/70">
              <span className="text-xs font-bold text-[#0F172A]">
                Hospital Logo (PNG/JPG)
              </span>
              {uploadingKind === "logo" ? (
                <Loader2 className="size-4 animate-spin text-[#00685F]" />
              ) : (
                <Upload className="size-4 text-[#00685F]" />
              )}
              <span className="text-[11px] text-[#475569]">
                {form.logoUrl ? "Replace logo image" : "Upload logo (max 2 MB)"}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) =>
                  void handleAssetUpload("logo", e.target.files?.[0] ?? null)
                }
              />
            </label>

            <label className="glass-inset flex cursor-pointer flex-col items-center justify-center gap-2 p-4 text-center hover:bg-white/70">
              <span className="text-xs font-bold text-[#0F172A]">
                Authorised Signature
              </span>
              {uploadingKind === "signature" ? (
                <Loader2 className="size-4 animate-spin text-[#00685F]" />
              ) : (
                <Upload className="size-4 text-[#00685F]" />
              )}
              <span className="text-[11px] text-[#475569]">
                {form.signatureUrl
                  ? "Replace signature image"
                  : "Upload signature (max 2 MB)"}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) =>
                  void handleAssetUpload(
                    "signature",
                    e.target.files?.[0] ?? null
                  )
                }
              />
            </label>
          </div>

          {/* Hospital Header Details */}
          <div className="space-y-3 border-b border-slate-200/70 pb-5">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Hospital &amp; Registration Details
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-bold text-[#475569]">
                  Hospital Name *
                </label>
                <input
                  required
                  value={form.hospitalName}
                  onChange={(e) => setField("hospitalName", e.target.value)}
                  className="glass-input h-10 w-full px-3 text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-bold text-[#475569]">
                  Address *
                </label>
                <input
                  required
                  value={form.address}
                  onChange={(e) => setField("address", e.target.value)}
                  className="glass-input h-10 w-full px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#475569]">
                  Phone *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  title="Enter a 10-digit contact number (numbers only)"
                  required
                  placeholder="9876543210"
                  value={form.phone}
                  onChange={(e) =>
                    setField("phone", sanitizePhoneInput(e.target.value))
                  }
                  className="glass-input h-10 w-full px-3 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#475569]">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setField("email", e.target.value)}
                  className="glass-input h-10 w-full px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#475569]">
                  Reg. No.
                </label>
                <input
                  value={form.regNo}
                  onChange={(e) => setField("regNo", e.target.value)}
                  className="glass-input h-10 w-full px-3 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#475569]">GSTIN</label>
                <input
                  value={form.gstin}
                  onChange={(e) => setField("gstin", e.target.value)}
                  placeholder="24ABCDE1234F1Z5"
                  className="glass-input h-10 w-full px-3 font-mono text-xs uppercase"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#475569]">
                  Bill Number Prefix *
                </label>
                <input
                  required
                  value={form.billPrefix}
                  onChange={(e) =>
                    setField("billPrefix", e.target.value.toUpperCase())
                  }
                  className="glass-input h-10 w-full px-3 font-mono text-xs uppercase"
                />
              </div>
            </div>
          </div>

          {/* Bank / UPI / Terms */}
          <div className="space-y-3 border-b border-slate-200/70 pb-5">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Bank / UPI &amp; Footer Terms
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                placeholder="Bank Name"
                value={form.bankName}
                onChange={(e) => setField("bankName", e.target.value)}
                className="glass-input h-9 px-3 text-xs"
              />
              <input
                placeholder="Account Holder Name"
                value={form.bankAccountName}
                onChange={(e) => setField("bankAccountName", e.target.value)}
                className="glass-input h-9 px-3 text-xs"
              />
              <input
                placeholder="Account Number"
                value={form.bankAccountNo}
                onChange={(e) => setField("bankAccountNo", e.target.value)}
                className="glass-input h-9 px-3 font-mono text-xs"
              />
              <input
                placeholder="IFSC Code"
                value={form.bankIfsc}
                onChange={(e) =>
                  setField("bankIfsc", e.target.value.toUpperCase())
                }
                className="glass-input h-9 px-3 font-mono text-xs"
              />
              <input
                placeholder="UPI ID (e.g. hospital@upi)"
                value={form.upiId}
                onChange={(e) => setField("upiId", e.target.value)}
                className="glass-input h-9 px-3 font-mono text-xs sm:col-span-2"
              />
              <textarea
                rows={3}
                placeholder="Terms & Conditions (one per line)"
                value={form.terms}
                onChange={(e) => setField("terms", e.target.value)}
                className="glass-input p-3 text-xs sm:col-span-2"
              />
              <input
                placeholder="Footer Note"
                value={form.footerNote}
                onChange={(e) => setField("footerNote", e.target.value)}
                className="glass-input h-9 px-3 text-xs sm:col-span-2"
              />
            </div>
          </div>

          {/* Default Service Rates */}
          <div className="space-y-3 border-b border-slate-200/70 pb-5">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Default Service Rates (₹)
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {(
                [
                  ["nursingRatePerDay", "Nursing / Day"],
                  ["defaultConsultationFee", "Consultation"],
                  ["defaultOtRate", "OT Charge"],
                  ["defaultLabRate", "Lab / Test"],
                  ["defaultMedicinePrice", "Medicine Unit"],
                  ["defaultCosmeticRate", "Cosmetic Surgery"],
                ] as const
              )
                .filter(([key]) => {
                  if (key === "defaultOtRate" && !hasOt) return false;
                  if (
                    !hasAnyInpatientBeds &&
                    key !== "defaultConsultationFee" &&
                    key !== "defaultMedicinePrice" &&
                    !(key === "defaultOtRate" && hasOt)
                  ) {
                    return false;
                  }
                  return true;
                })
                .map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label className="text-[11px] font-bold text-[#475569]">
                    {label}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form[key]}
                    onChange={(e) => setField(key, Number(e.target.value))}
                    className="glass-input h-9 w-full px-3 font-mono text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Editable GST Rates */}
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              GST Rates (%) — Saved Per Bill
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {hasAnyInpatientBeds && (
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#475569]">
                    Room Threshold (₹/day)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={form.roomGstThreshold}
                    onChange={(e) =>
                      setField("roomGstThreshold", Number(e.target.value))
                    }
                    className="glass-input h-9 w-full px-3 font-mono text-xs"
                  />
                </div>
              )}
              {(
                [
                  ["consultationGstRate", "Consultation %"],
                  ["testsGstRate", "Lab / Tests %"],
                  ["nursingGstRate", "Nursing %"],
                  ["otGstRate", "OT %"],
                  ["icuRoomGstRate", "ICU/CCU/NICU %"],
                  ["standardRoomGstOverThresholdRate", "Room > Threshold %"],
                  ["inpatientPharmacyGstRate", "Admitted Meds %"],
                  ["outpatientMedicineGstDefaultRate", "OPD Meds Default %"],
                  ["cosmeticGstRate", "Cosmetic Surgery %"],
                ] as const
              )
                .filter(([key]) => {
                  if (key === "icuRoomGstRate" && !hasIcu) return false;
                  if (key === "otGstRate" && !hasOt) return false;
                  if (
                    !hasAnyInpatientBeds &&
                    key !== "consultationGstRate" &&
                    key !== "outpatientMedicineGstDefaultRate" &&
                    !(key === "otGstRate" && hasOt)
                  ) {
                    return false;
                  }
                  return true;
                })
                .map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label className="text-[11px] font-bold text-[#475569]">
                    {label}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={form[key]}
                    onChange={(e) => setField(key, Number(e.target.value))}
                    className="glass-input h-9 w-full px-3 font-mono text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="glass-btn-solid h-11 px-7 text-sm"
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="size-4" />
                  Save Bill Settings
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Classic A4 Bill Preview */}
        <section className="space-y-3 xl:col-span-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Live A4 Bill Preview (Black &amp; White Print Friendly)
            </h2>
            <span className="rounded-full border border-[#00685F]/30 bg-[#E6F4F1] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#003732]">
              LIVE SYNC
            </span>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-300/70 bg-slate-200/70 p-4">
            <PrintableBill bill={previewBill} compactPreview />
          </div>
        </section>
      </div>
    </div>
  );
}
