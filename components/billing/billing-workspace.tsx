"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  Download,
  FileCheck2,
  FilePlus2,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { PrintableBill } from "@/components/billing/printable-bill";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  BILL_CATEGORY_ORDER,
  formatInr,
  resolveDefaultGstRate,
  type BillChargeCategoryType,
} from "@/lib/billing/calculations";
import type { BillSettingsView } from "@/lib/services/bill-settings";
import type {
  AdmittedPatientOption,
  BillDetailView,
  BillItemView,
  BillSummaryRow,
  OutpatientOption,
} from "@/lib/services/billing";

interface BillingWorkspaceProps {
  initialAdmitted: AdmittedPatientOption[];
  initialOutpatients: OutpatientOption[];
  initialBills: BillSummaryRow[];
  initialSettings: BillSettingsView;
}

const MANUAL_BILL_CATEGORIES = BILL_CATEGORY_ORDER.filter(
  (c) => c.category !== "PHARMACY"
);

export function BillingWorkspace({
  initialAdmitted,
  initialOutpatients,
  initialBills,
  initialSettings,
}: BillingWorkspaceProps): React.JSX.Element {
  const router = useRouter();
  const [admitted, setAdmitted] =
    React.useState<AdmittedPatientOption[]>(initialAdmitted);
  const [outpatients, setOutpatients] =
    React.useState<OutpatientOption[]>(initialOutpatients);
  const [bills, setBills] = React.useState<BillSummaryRow[]>(initialBills);
  const [settings, setSettings] =
    React.useState<BillSettingsView>(initialSettings);

  const [selectedBill, setSelectedBill] = React.useState<BillDetailView | null>(
    null
  );
  const [loadingBill, setLoadingBill] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  // Outpatient / Retail Medicine bill creator
  const [opdPatientId, setOpdPatientId] = React.useState(
    initialOutpatients[0]?.id ?? ""
  );

  // Discount state
  const [discountType, setDiscountType] = React.useState<"FLAT" | "PERCENT">(
    "FLAT"
  );
  const [discountValue, setDiscountValue] = React.useState("0");

  // Manual Add Charge form
  const [newCategory, setNewCategory] =
    React.useState<BillChargeCategoryType>("LAB");
  const [newParticulars, setNewParticulars] = React.useState("");
  const [newRate, setNewRate] = React.useState(
    String(initialSettings.defaultLabRate)
  );
  const [newQty, setNewQty] = React.useState("1");
  const [newGstRate, setNewGstRate] = React.useState(
    String(initialSettings.testsGstRate)
  );

  // Inline Edit Charge modal
  const [editingItem, setEditingItem] = React.useState<BillItemView | null>(
    null
  );
  const [editParticulars, setEditParticulars] = React.useState("");
  const [editRate, setEditRate] = React.useState("");
  const [editQty, setEditQty] = React.useState("");
  const [editGst, setEditGst] = React.useState("");

  // Payment form
  const [payAmount, setPayAmount] = React.useState("");
  const [payMode, setPayMode] = React.useState<
    "CASH" | "UPI" | "CARD" | "INSURANCE"
  >("CASH");
  const [payIsAdvance, setPayIsAdvance] = React.useState(false);
  const [payRef, setPayRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");

  // Finalize & Discharge confirmation modal
  const [finalizeOpen, setFinalizeOpen] = React.useState(false);
  const [finalizeNotes, setFinalizeNotes] = React.useState("");

  // Cancel modal (mandatory reason)
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState("");

  const [showPrintSheet, setShowPrintSheet] = React.useState(false);

  const isLocked =
    selectedBill !== null &&
    (selectedBill.isLocked || selectedBill.status !== "PROVISIONAL");

  const refreshDashboard = React.useCallback(async (): Promise<void> => {
    const res = await fetch("/api/receptionist/bills", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      admittedPatients: AdmittedPatientOption[];
      outpatients: OutpatientOption[];
      bills: BillSummaryRow[];
      settings: BillSettingsView;
    };
    setAdmitted(json.admittedPatients);
    setOutpatients(json.outpatients);
    setBills(json.bills);
    setSettings(json.settings);
  }, []);

  function syncDiscountInputs(bill: BillDetailView): void {
    setDiscountType(bill.discountType);
    setDiscountValue(String(bill.discountValue));
  }

  function applyDefaultRateForCategory(cat: BillChargeCategoryType): void {
    setNewCategory(cat);
    const defaultRate =
      cat === "NURSING"
        ? settings.nursingRatePerDay
        : cat === "DOCTOR_FEE"
          ? settings.defaultConsultationFee
          : cat === "OT"
            ? settings.defaultOtRate
            : cat === "LAB"
              ? settings.defaultLabRate
              : cat === "PHARMACY"
                ? settings.defaultMedicinePrice
                : cat === "COSMETIC"
                  ? settings.defaultCosmeticRate
                  : 0;
    setNewRate(String(defaultRate));
    const gst = resolveDefaultGstRate({
      category: cat,
      rate: defaultRate,
      config: settings,
    });
    setNewGstRate(String(gst));
  }

  async function openOrCreateAdmissionBill(
    bedBookingId: string
  ): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setLoadingBill(true);
    try {
      const res = await fetch("/api/receptionist/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bedBookingId }),
      });
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to load patient bill.");
        return;
      }
      setSelectedBill(json.bill);
      syncDiscountInputs(json.bill);
      setPayAmount(
        json.bill.balanceAmount > 0 ? String(json.bill.balanceAmount) : ""
      );
      await refreshDashboard();
    } catch {
      setError("Network error while opening bill.");
    } finally {
      setLoadingBill(false);
    }
  }

  async function createOutpatientBill(): Promise<void> {
    if (!opdPatientId) return;
    setError(null);
    setSuccessMsg(null);
    setLoadingBill(true);
    try {
      const res = await fetch("/api/receptionist/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId: opdPatientId, isOutpatientSale: true }),
      });
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to create outpatient bill.");
        return;
      }
      setSelectedBill(json.bill);
      syncDiscountInputs(json.bill);
      setNewCategory("DOCTOR_FEE");
      setNewRate(String(settings.defaultConsultationFee));
      setNewGstRate(String(settings.consultationGstRate));
      setSuccessMsg(
        `Outpatient (OPD) bill ${json.bill.billNumber} created. Any pharmacy orders dispatched for this patient sync automatically.`
      );
      await refreshDashboard();
    } catch {
      setError("Network error while creating outpatient bill.");
    } finally {
      setLoadingBill(false);
    }
  }

  async function openExistingBill(billId: string): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setLoadingBill(true);
    try {
      const res = await fetch(`/api/receptionist/bills/${billId}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to load bill.");
        return;
      }
      setSelectedBill(json.bill);
      syncDiscountInputs(json.bill);
      setPayAmount(
        json.bill.balanceAmount > 0 ? String(json.bill.balanceAmount) : ""
      );
    } catch {
      setError("Network error while loading bill.");
    } finally {
      setLoadingBill(false);
    }
  }

  async function handleSyncCharges(): Promise<void> {
    if (!selectedBill) return;
    setError(null);
    setSuccessMsg(null);
    setBusyAction("sync");
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/sync-charges`,
        { method: "POST" }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        addedCount?: number;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to sync charges.");
        return;
      }
      setSelectedBill(json.bill);
      setSuccessMsg(
        json.addedCount && json.addedCount > 0
          ? `Synced ${json.addedCount} new charge(s) from hospital records.`
          : "All charges from existing records are already loaded (no duplicates)."
      );
      await refreshDashboard();
    } catch {
      setError("Network error while syncing charges.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddItem(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!selectedBill) return;
    setError(null);
    setSuccessMsg(null);
    setBusyAction("add-item");
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/items`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category: newCategory,
            particulars: newParticulars,
            rate: Number(newRate),
            qty: Number(newQty),
            gstRate: Number(newGstRate),
          }),
        }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to add charge item.");
        return;
      }
      setSelectedBill(json.bill);
      setNewParticulars("");
      setNewQty("1");
      setSuccessMsg("Charge item added and GST recalculated.");
      await refreshDashboard();
    } catch {
      setError("Network error while adding charge.");
    } finally {
      setBusyAction(null);
    }
  }

  function startEditItem(item: BillItemView): void {
    setEditingItem(item);
    setEditParticulars(item.particulars);
    setEditRate(String(item.rate));
    setEditQty(String(item.qty));
    setEditGst(String(item.gstRate));
  }

  async function handleSaveEditItem(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!selectedBill || !editingItem) return;
    setError(null);
    setBusyAction("edit-item");
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/items/${editingItem.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            particulars: editParticulars,
            rate: Number(editRate),
            qty: Number(editQty),
            gstRate: Number(editGst),
          }),
        }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to update item.");
        return;
      }
      setSelectedBill(json.bill);
      setEditingItem(null);
      await refreshDashboard();
    } catch {
      setError("Network error while updating item.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteItem(itemId: string): Promise<void> {
    if (!selectedBill) return;
    setError(null);
    setBusyAction(itemId);
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/items/${itemId}`,
        { method: "DELETE" }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to delete item.");
        return;
      }
      setSelectedBill(json.bill);
      await refreshDashboard();
    } catch {
      setError("Network error while deleting item.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveDiscount(): Promise<void> {
    if (!selectedBill) return;
    setError(null);
    setSuccessMsg(null);
    setBusyAction("discount");
    try {
      const res = await fetch(`/api/receptionist/bills/${selectedBill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          discountType,
          discountValue: Number(discountValue) || 0,
        }),
      });
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to save discount.");
        return;
      }
      setSelectedBill(json.bill);
      setSuccessMsg(
        "Provisional bill saved with updated discount — bed remains OCCUPIED until Final Bill & Discharge."
      );
      await refreshDashboard();
    } catch {
      setError("Network error while saving provisional bill.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRecordPayment(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!selectedBill) return;
    setError(null);
    setSuccessMsg(null);
    setBusyAction("payment");
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/payments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: Number(payAmount),
            mode: payMode,
            isAdvance: payIsAdvance,
            referenceNo: payRef,
            notes: payNotes,
          }),
        }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to record payment.");
        return;
      }
      setSelectedBill(json.bill);
      setPayAmount(
        json.bill.balanceAmount > 0 ? String(json.bill.balanceAmount) : ""
      );
      setPayRef("");
      setPayNotes("");
      setPayIsAdvance(false);
      setSuccessMsg("Payment recorded and balance updated.");
      await refreshDashboard();
    } catch {
      setError("Network error while recording payment.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleFinalizeBill(): Promise<void> {
    if (!selectedBill) return;
    setError(null);
    setSuccessMsg(null);
    setBusyAction("finalize");
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/finalize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes: finalizeNotes }),
        }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        releasedBedNumber?: string | null;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to finalize bill.");
        return;
      }
      setSelectedBill(json.bill);
      setFinalizeOpen(false);
      setFinalizeNotes("");
      setSuccessMsg(
        json.releasedBedNumber
          ? `Final Bill ${json.bill.billNumber} locked! Patient discharged & Bed ${json.releasedBedNumber} is now AVAILABLE.`
          : `Final Bill ${json.bill.billNumber} locked.`
      );
      await refreshDashboard();
      router.refresh();
    } catch {
      setError("Network error while finalizing bill.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCancelBill(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!selectedBill) return;
    setError(null);
    setSuccessMsg(null);
    setBusyAction("cancel");
    try {
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/cancel`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: cancelReason }),
        }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to cancel bill.");
        return;
      }
      setSelectedBill(json.bill);
      setCancelOpen(false);
      setCancelReason("");
      setSuccessMsg(
        `Bill ${json.bill.billNumber} cancelled. No occupied bed was automatically re-assigned.`
      );
      await refreshDashboard();
      router.refresh();
    } catch {
      setError("Network error while cancelling bill.");
    } finally {
      setBusyAction(null);
    }
  }

  function handlePrint(): void {
    setShowPrintSheet(true);
    setTimeout(() => window.print(), 100);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="editorial-heading">Billing &amp; Discharge</h1>
          <p className="text-sm text-[#475569]">
            Day 1 room, nursing, and doctor consultancy fees are added
            immediately upon bed allotment, Day 2+ adds automatically each new
            day, and pharmacy charges sync automatically on dispatch.
          </p>
        </div>
        {selectedBill && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="glass-btn-secondary h-9 px-4 text-xs"
            >
              <Printer className="size-3.5" />
              Print A4
            </button>
            <a
              href={`/api/receptionist/bills/${selectedBill.id}/pdf`}
              className="glass-btn-primary h-9 px-4 text-xs"
            >
              <Download className="size-3.5" />
              Download PDF
            </a>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-4 py-3 text-xs font-bold text-[#881337] print:hidden"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/85 px-4 py-3 text-xs font-bold text-[#003732] print:hidden">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:hidden">
        {/* Left Sidebar: Admitted Patients + Outpatient Sale + Recent Bills */}
        <aside className="space-y-4 lg:col-span-4">
          <section className="glass-card space-y-3 p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-[#0F172A]">
              <BedDouble className="size-4 text-[#00685F]" />
              Admitted &amp; Pending Bills ({admitted.length})
            </h2>
            {admitted.length === 0 ? (
              <p className="py-3 text-xs text-[#475569]">
                No currently admitted patients or pending discharge bills. Allot
                a bed in <strong>Bed Booking</strong> first.
              </p>
            ) : (
              <div className="space-y-2">
                {admitted.map((adm) => {
                  const isActive =
                    selectedBill?.bedBookingId === adm.bedBookingId;
                  return (
                    <button
                      key={adm.bedBookingId}
                      type="button"
                      onClick={() =>
                        void openOrCreateAdmissionBill(adm.bedBookingId)
                      }
                      className={`w-full rounded-2xl border p-3 text-left transition-all ${
                        isActive
                          ? "border-[#00685F] bg-[#E6F4F1]/90 shadow-sm"
                          : "border-white/80 bg-white/45 hover:bg-white/75"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-extrabold text-[#0F172A]">
                          {adm.patientName}
                        </span>
                        <span className="rounded-full border border-[#00685F]/30 bg-white/80 px-2 py-0.5 font-mono text-[10px] font-bold text-[#003732]">
                          {adm.bedNumber}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#475569]">
                        {adm.wardLabel} · {adm.bookingNumber}
                        {adm.doctorName ? ` · ${adm.doctorName}` : ""}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {adm.status === "DISCHARGED" && (
                          <span className="rounded-full border border-amber-400/60 bg-amber-50 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-900">
                            BED RELEASED · BILL PENDING
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-[#00685F]">
                          {adm.existingBillNumber
                            ? `${adm.existingBillNumber} (${adm.existingBillStatus})`
                            : "Click to open Provisional Bill"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="glass-card space-y-2.5 p-4">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Outpatient (OPD) Bill
            </h2>
            <select
              value={opdPatientId}
              onChange={(e) => setOpdPatientId(e.target.value)}
              className="glass-input h-9 w-full px-3 text-xs"
            >
              <option value="">Select patient...</option>
              {outpatients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.phone ? ` · ${p.phone}` : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!opdPatientId || loadingBill}
              onClick={() => void createOutpatientBill()}
              className="glass-btn-secondary h-9 w-full text-xs"
            >
              <FilePlus2 className="size-3.5" />
              New OPD Bill
            </button>
          </section>

          <section className="glass-card space-y-2.5 p-4">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Recent Bills ({bills.length})
            </h2>
            {bills.length === 0 ? (
              <p className="text-xs text-[#475569]">No bills generated yet.</p>
            ) : (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {bills.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => void openExistingBill(b.id)}
                    className={`w-full rounded-xl border p-2.5 text-left text-xs transition-all ${
                      selectedBill?.id === b.id
                        ? "border-[#00685F] bg-[#E6F4F1]/90"
                        : "border-white/80 bg-white/40 hover:bg-white/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">
                        {b.billNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
                          b.status === "FINAL"
                            ? "bg-[#00685F] text-white"
                            : b.status === "CANCELLED"
                              ? "bg-[#FFE4E6] text-[#881337]"
                              : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    <p className="truncate font-semibold text-[#334155]">
                      {b.patientName}
                    </p>
                    <p className="font-mono text-[10px] text-[#475569]">
                      Total: {formatInr(b.grandTotal)} · Bal:{" "}
                      {formatInr(b.balanceAmount)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Main Right Workspace */}
        <section className="space-y-5 lg:col-span-8">
          {loadingBill ? (
            <div className="glass-card flex items-center justify-center gap-2 py-20 text-sm text-[#475569]">
              <Loader2 className="size-4 animate-spin text-[#00685F]" />
              Loading bill &amp; auto-charges...
            </div>
          ) : !selectedBill ? (
            <div className="glass-card flex flex-col items-center justify-center gap-2 px-6 py-20 text-center">
              <FileCheck2 className="size-8 text-[#00685F]" />
              <p className="text-base font-extrabold text-[#0F172A]">
                Select an admitted patient or bill
              </p>
              <p className="max-w-md text-xs text-[#475569]">
                Clicking an admitted patient automatically creates/opens their
                Provisional Bill and pulls bed, nursing, doctor fee, lab, and
                dispensed pharmacy charges with GST calculated from Bill
                Settings.
              </p>
            </div>
          ) : (
            <>
              {/* Header Bar */}
              <div className="glass-card space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/70 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#0F172A]">
                        {selectedBill.billNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          selectedBill.status === "FINAL"
                            ? "bg-[#00685F] text-white"
                            : selectedBill.status === "CANCELLED"
                              ? "bg-[#FFE4E6] text-[#881337]"
                              : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {selectedBill.status}
                        {selectedBill.isLocked ? " · LOCKED" : ""}
                      </span>
                    </div>
                    <p className="mt-1 text-base font-extrabold text-[#0F172A]">
                      {selectedBill.patient.name}{" "}
                      <span className="font-mono text-xs font-normal text-[#475569]">
                        ({selectedBill.patient.uid})
                      </span>
                    </p>
                    <p className="text-xs text-[#475569]">
                      {selectedBill.bedLabel ?? "Outpatient / Retail"} · Doctor:{" "}
                      {selectedBill.doctorName ?? "—"} · Admission:{" "}
                      {selectedBill.admissionNumber ?? "OPD"}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!isLocked && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleSyncCharges()}
                        className="glass-btn-secondary h-8 px-3 text-xs"
                      >
                        <RefreshCw
                          className={`size-3.5 ${
                            busyAction === "sync" ? "animate-spin" : ""
                          }`}
                        />
                        Sync Records
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowPrintSheet((v) => !v)}
                      className="glass-btn-secondary h-8 px-3 text-xs"
                    >
                      {showPrintSheet ? "Hide A4 View" : "Show A4 View"}
                    </button>
                  </div>
                </div>

                {/* Summary Strip */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="glass-inset p-3">
                    <p className="text-[10px] font-bold text-[#475569] uppercase">
                      Grand Total
                    </p>
                    <p className="font-mono text-lg font-extrabold text-[#0F172A]">
                      {formatInr(selectedBill.grandTotal)}
                    </p>
                  </div>
                  <div className="glass-inset p-3">
                    <p className="text-[10px] font-bold text-[#475569] uppercase">
                      CGST / SGST
                    </p>
                    <p className="font-mono text-xs font-bold text-[#334155]">
                      {formatInr(selectedBill.cgstTotal)} /{" "}
                      {formatInr(selectedBill.sgstTotal)}
                    </p>
                  </div>
                  <div className="glass-inset p-3">
                    <p className="text-[10px] font-bold text-[#475569] uppercase">
                      Paid (Adv: {formatInr(selectedBill.advancePaid)}
                      {selectedBill.pharmacyPaid > 0
                        ? ` · Pharm: ${formatInr(selectedBill.pharmacyPaid)}`
                        : ""}
                      )
                    </p>
                    <p className="font-mono text-lg font-extrabold text-[#00685F]">
                      {formatInr(selectedBill.paidAmount)}
                    </p>
                  </div>
                  <div className="glass-inset p-3">
                    <p className="text-[10px] font-bold text-[#475569] uppercase">
                      Balance Due
                    </p>
                    <p className="font-mono text-lg font-extrabold text-[#B45309]">
                      {formatInr(selectedBill.balanceAmount)}
                    </p>
                  </div>
                </div>

                {/* Pharmacy Total (View Only — 100% Auto-Credited to Paid) */}
                {(selectedBill.pharmacySummary.totalBilled > 0 ||
                  selectedBill.pharmacyPaid > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#00685F]/25 bg-[#E6F4F1]/55 px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                      <span className="font-bold text-[#0F172A]">
                        Pharmacy in Bill (View Only):{" "}
                        <span className="font-mono">
                          {formatInr(selectedBill.pharmacySummary.totalBilled)}
                        </span>
                      </span>
                      <span className="font-bold text-[#00685F]">
                        Auto-Added to Paid (Pharmacy):{" "}
                        <span className="font-mono">
                          {formatInr(selectedBill.pharmacySummary.paidAtPharmacy)}
                        </span>
                      </span>
                    </div>
                    <span className="rounded-full border border-[#00685F]/30 bg-white/85 px-2.5 py-0.5 text-[10px] font-bold text-[#003732]">
                      Paid at Pharmacy · View Only (₹0 added to Balance Due)
                    </span>
                  </div>
                )}

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!isLocked && (
                      <>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleSaveDiscount()}
                          className="glass-btn-secondary h-9 px-4 text-xs"
                        >
                          Provisional Bill (Save)
                        </button>
                        <button
                          type="button"
                          disabled={
                            busyAction !== null ||
                            selectedBill.items.length === 0
                          }
                          onClick={() => setFinalizeOpen(true)}
                          className="glass-btn-solid h-9 px-4 text-xs"
                        >
                          <Lock className="size-3.5" />
                          Final Bill &amp; Discharge
                        </button>
                      </>
                    )}
                    {selectedBill.status !== "CANCELLED" && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setCancelOpen(true)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-4 text-xs font-bold text-[#881337] hover:bg-[#FECDD3]"
                      >
                        <XCircle className="size-3.5" />
                        Cancel Bill
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Line Items Editor */}
              <div className="glass-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#0F172A]">
                    Charge Line Items ({selectedBill.items.length})
                  </h3>
                  {!isLocked && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-[#475569]">Discount:</span>
                      <select
                        value={discountType}
                        onChange={(e) =>
                          setDiscountType(e.target.value as "FLAT" | "PERCENT")
                        }
                        className="glass-input h-8 px-2 text-xs"
                      >
                        <option value="FLAT">₹ Flat</option>
                        <option value="PERCENT">% Percent</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={discountValue}
                        onChange={(e) => setDiscountValue(e.target.value)}
                        className="glass-input h-8 w-24 px-2 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyAction === "discount"}
                        onClick={() => void handleSaveDiscount()}
                        className="glass-btn-secondary h-8 px-3 text-xs"
                      >
                        Apply
                      </button>
                    </div>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-300/70 text-left text-[#475569]">
                        <th className="py-2 pr-2 font-bold">Category</th>
                        <th className="py-2 pr-2 font-bold">Particulars</th>
                        <th className="py-2 pr-2 text-right font-bold">Rate</th>
                        <th className="py-2 pr-2 text-right font-bold">Qty</th>
                        <th className="py-2 pr-2 text-right font-bold">GST%</th>
                        <th className="py-2 pr-2 text-right font-bold">Total</th>
                        {!isLocked && (
                          <th className="py-2 text-right font-bold">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60">
                      {selectedBill.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 pr-2 font-mono text-[11px] font-bold text-[#003732]">
                            {item.code}
                          </td>
                          <td className="py-2 pr-2 font-medium text-[#0F172A]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{item.particulars}</span>
                              {item.category === "PHARMACY" && (
                                <span className="rounded-full border border-[#00685F]/30 bg-[#E6F4F1] px-2 py-0.5 font-mono text-[10px] font-bold text-[#003732]">
                                  Paid at Pharmacy (View Only)
                                </span>
                              )}
                              {item.category === "DOCTOR_FEE" &&
                                item.sourceRef?.startsWith("auto:doc:") && (
                                  <span className="rounded-full border border-[#00685F]/30 bg-[#E6F4F1] px-2 py-0.5 font-mono text-[10px] font-bold text-[#003732]">
                                    Paid (1st Visit)
                                  </span>
                                )}
                              {item.category === "DOCTOR_FEE" &&
                                item.sourceRef?.startsWith(
                                  "auto:docdaily:"
                                ) && (
                                  <span className="rounded-full border border-amber-400/60 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                                    Due (Per Day)
                                  </span>
                                )}
                            </div>
                          </td>
                          <td className="py-2 pr-2 text-right font-mono">
                            {item.rate.toFixed(2)}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono">
                            {item.qty}
                          </td>
                          <td className="py-2 pr-2 text-right font-mono">
                            {item.gstRate}%
                          </td>
                          <td className="py-2 pr-2 text-right font-mono font-bold">
                            {formatInr(item.totalAmount)}
                          </td>
                          {!isLocked && (
                            <td className="py-2 text-right whitespace-nowrap">
                              {item.category === "PHARMACY" ? (
                                <span className="font-mono text-[10px] font-semibold text-[#64748B]">
                                  Auto · Pharmacy
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditItem(item)}
                                    className="mr-2 font-bold text-[#00685F] hover:underline"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyAction === item.id}
                                    onClick={() =>
                                      void handleDeleteItem(item.id)
                                    }
                                    className="inline-flex items-center text-[#E11D48] hover:opacity-75"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </button>
                                </>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Manual Add Charge Row */}
                {!isLocked && (
                  <form
                    onSubmit={handleAddItem}
                    className="grid grid-cols-1 gap-2 rounded-2xl border border-[#00685F]/20 bg-[#E6F4F1]/35 p-3 sm:grid-cols-12"
                  >
                    <select
                      value={newCategory}
                      onChange={(e) =>
                        applyDefaultRateForCategory(
                          e.target.value as BillChargeCategoryType
                        )
                      }
                      className="glass-input h-9 px-2 text-xs sm:col-span-3"
                    >
                      {MANUAL_BILL_CATEGORIES.map((c) => (
                        <option key={c.category} value={c.category}>
                          {c.shortLabel}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Particulars (e.g. CBC Test / Cosmetic)"
                      value={newParticulars}
                      onChange={(e) => setNewParticulars(e.target.value)}
                      className="glass-input h-9 px-3 text-xs sm:col-span-4"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      placeholder="Rate"
                      value={newRate}
                      onChange={(e) => setNewRate(e.target.value)}
                      className="glass-input h-9 px-2 font-mono text-xs sm:col-span-2"
                    />
                    <input
                      type="number"
                      min={0.1}
                      step="0.1"
                      required
                      placeholder="Qty"
                      value={newQty}
                      onChange={(e) => setNewQty(e.target.value)}
                      className="glass-input h-9 px-2 font-mono text-xs sm:col-span-1"
                    />
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      required
                      title="GST %"
                      value={newGstRate}
                      onChange={(e) => setNewGstRate(e.target.value)}
                      className="glass-input h-9 px-2 font-mono text-xs sm:col-span-1"
                    />
                    <button
                      type="submit"
                      disabled={busyAction === "add-item"}
                      className="glass-btn-solid h-9 px-2 text-xs sm:col-span-1"
                      title="Add Charge"
                    >
                      <Plus className="size-4" />
                    </button>
                    <p className="text-[11px] font-medium text-[#475569] sm:col-span-12">
                      Pharmacy charges are added automatically when Hospital
                      Pharmacy dispatches an order (manual pharmacy entry is
                      disabled).
                    </p>
                  </form>
                )}
              </div>

              {/* Payments Section */}
              {selectedBill.status !== "CANCELLED" && (
                <div className="glass-card space-y-3 p-5">
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#0F172A]">
                    <Wallet className="size-4 text-[#00685F]" />
                    Payments (Cash / UPI / Card / Insurance)
                  </h3>
                  <form
                    onSubmit={handleRecordPayment}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                  >
                    <input
                      type="number"
                      min={0.01}
                      step="0.01"
                      required
                      placeholder="Amount (₹)"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="glass-input h-9 px-3 font-mono text-xs sm:col-span-3"
                    />
                    <select
                      value={payMode}
                      onChange={(e) =>
                        setPayMode(
                          e.target.value as "CASH" | "UPI" | "CARD" | "INSURANCE"
                        )
                      }
                      className="glass-input h-9 px-2 text-xs sm:col-span-2"
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="CARD">Card</option>
                      <option value="INSURANCE">Insurance</option>
                    </select>
                    <input
                      placeholder="Ref / Txn / Policy No."
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      className="glass-input h-9 px-3 font-mono text-xs sm:col-span-3"
                    />
                    <label className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#334155] sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={payIsAdvance}
                        onChange={(e) => setPayIsAdvance(e.target.checked)}
                      />
                      Advance
                    </label>
                    <button
                      type="submit"
                      disabled={busyAction === "payment"}
                      className="glass-btn-primary h-9 px-3 text-xs sm:col-span-2"
                    >
                      Record
                    </button>
                  </form>
                  {selectedBill.payments.length > 0 && (
                    <div className="space-y-1 text-xs">
                      {selectedBill.payments.map((p) => (
                        <div
                          key={p.id}
                          className="glass-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                        >
                          <span className="flex flex-wrap items-center gap-1.5 font-semibold text-[#0F172A]">
                            <span>
                              {p.mode}
                              {p.isAdvance ? " (Advance)" : ""}
                            </span>
                            {p.isPharmacyPayment && (
                              <span className="rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-2 py-0.5 font-mono text-[10px] font-bold text-[#003732]">
                                Paid at Pharmacy
                              </span>
                            )}
                            {p.sourceRef?.startsWith("auto:docpay:") && (
                              <span className="rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-2 py-0.5 font-mono text-[10px] font-bold text-[#003732]">
                                1st Consultancy Paid
                              </span>
                            )}
                            <span>
                              ·{" "}
                              <span className="font-mono">
                                {formatInr(p.amount)}
                              </span>
                              {p.referenceNo ? ` · Ref: ${p.referenceNo}` : ""}
                            </span>
                          </span>
                          <span className="font-mono text-[10px] text-[#475569]">
                            {new Date(p.paidAt).toLocaleString("en-IN")} ·{" "}
                            {p.receivedByName}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {/* Printable A4 Sheet (visible when toggled OR always when printing) */}
      {selectedBill && (
        <div
          className={
            showPrintSheet ? "block" : "hidden print:block"
          }
        >
          <PrintableBill bill={selectedBill} />
        </div>
      )}

      {/* Edit Item Modal */}
      <Dialog
        open={editingItem !== null}
        onOpenChange={(open) => {
          if (!open) setEditingItem(null);
        }}
      >
        <DialogContent className="rounded-3xl bg-white p-6 sm:max-w-md">
          <form onSubmit={handleSaveEditItem} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="text-base font-extrabold">
                Edit Charge Line Item
              </DialogTitle>
            </DialogHeader>
            <input
              required
              value={editParticulars}
              onChange={(e) => setEditParticulars(e.target.value)}
              className="glass-input h-10 w-full px-3 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-bold">Rate (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={editRate}
                  onChange={(e) => setEditRate(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold">Qty</label>
                <input
                  type="number"
                  min={0.1}
                  step="0.1"
                  required
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold">GST %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  required
                  value={editGst}
                  onChange={(e) => setEditGst(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busyAction === "edit-item"}>
                Save Item
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Finalize & Discharge Confirmation Modal */}
      <Dialog open={finalizeOpen} onOpenChange={setFinalizeOpen}>
        <DialogContent className="rounded-3xl bg-white p-6 sm:max-w-md">
          {selectedBill && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="text-base font-extrabold text-[#0F172A]">
                  Confirm Final Bill &amp; Discharge
                </DialogTitle>
                <DialogDescription className="text-xs text-[#475569]">
                  This will permanently <strong>lock</strong>{" "}
                  {selectedBill.billNumber}
                  {selectedBill.bedLabel
                    ? `, save discharge date/time, close the admission, and mark ${selectedBill.bedLabel} as AVAILABLE.`
                    : "."}
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <p>
                  <strong>Patient:</strong> {selectedBill.patient.name}
                </p>
                <p>
                  <strong>Grand Total:</strong>{" "}
                  {formatInr(selectedBill.grandTotal)}
                </p>
                <p>
                  <strong>Total Paid:</strong>{" "}
                  {formatInr(selectedBill.paidAmount)}
                </p>
                <p>
                  <strong>Balance Due:</strong>{" "}
                  {formatInr(selectedBill.balanceAmount)}
                </p>
              </div>
              <Textarea
                rows={2}
                placeholder="Discharge remarks (optional)"
                value={finalizeNotes}
                onChange={(e) => setFinalizeNotes(e.target.value)}
                className="text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFinalizeOpen(false)}
                >
                  Keep Provisional
                </Button>
                <Button
                  type="button"
                  disabled={busyAction === "finalize"}
                  onClick={() => void handleFinalizeBill()}
                  className="bg-[#00685F] text-white hover:bg-[#00524B]"
                >
                  {busyAction === "finalize" ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    "Confirm Final Bill & Discharge"
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Cancel Bill Modal (Mandatory Reason) */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="rounded-3xl bg-white p-6 sm:max-w-md">
          <form onSubmit={handleCancelBill} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="text-base font-extrabold text-[#881337]">
                Cancel Bill — Mandatory Reason
              </DialogTitle>
              <DialogDescription className="text-xs text-[#475569]">
                Cancelling a bill locks it as CANCELLED. It will{" "}
                <strong>never</strong> automatically re-assign any occupied
                bed.
              </DialogDescription>
            </DialogHeader>
            <Textarea
              required
              minLength={3}
              rows={3}
              placeholder="Enter reason for cancelling this bill..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelOpen(false)}
              >
                Close
              </Button>
              <Button
                type="submit"
                disabled={busyAction === "cancel"}
                className="bg-[#E11D48] text-white hover:bg-[#BE123C]"
              >
                {busyAction === "cancel" ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  "Confirm Cancel Bill"
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
