"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  CreditCard,
  Download,
  FileCheck2,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  Wallet,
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
import {
  BILL_CATEGORY_ORDER,
  formatInr,
  resolveDefaultGstRate,
  type BillChargeCategoryType,
} from "@/lib/billing/calculations";
import type { BillSettingsView } from "@/lib/services/bill-settings";
import type {
  BillDetailView,
  BillItemView,
  BillSummaryRow,
  PendingBillPatientOption,
} from "@/lib/services/billing";
import type { HospitalBillingMode } from "@/lib/services/subscriptions";

interface BillingWorkspaceProps {
  initialPending: PendingBillPatientOption[];
  initialPaidBills: BillSummaryRow[];
  initialSettings: BillSettingsView;
  billingMode?: HospitalBillingMode;
  hasBedBooking?: boolean;
  hasIcu?: boolean;
  hasOt?: boolean;
}

const MANUAL_BILL_CATEGORIES = BILL_CATEGORY_ORDER.filter(
  (c) => c.category !== "PHARMACY"
);

type GatewayPayMode = "UPI" | "CARD" | "CASH" | "INSURANCE";

export function BillingWorkspace({
  initialPending,
  initialPaidBills,
  initialSettings,
  billingMode = "IPD_BED_AND_ICU",
  hasBedBooking = true,
  hasIcu = true,
  hasOt = false,
}: BillingWorkspaceProps): React.JSX.Element {
  const isOpdOnlyHospital = billingMode === "OPD_ONLY" && !hasOt;
  const router = useRouter();
  const [pendingPatients, setPendingPatients] =
    React.useState<PendingBillPatientOption[]>(initialPending);
  const [paidBills, setPaidBills] =
    React.useState<BillSummaryRow[]>(initialPaidBills);
  const [settings, setSettings] =
    React.useState<BillSettingsView>(initialSettings);

  const [selectedBill, setSelectedBill] = React.useState<BillDetailView | null>(
    null
  );
  const [loadingBill, setLoadingBill] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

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

  // Payment Gateway state
  const [payAmount, setPayAmount] = React.useState("");
  const [payMode, setPayMode] = React.useState<GatewayPayMode>("UPI");
  const [gatewayOpen, setGatewayOpen] = React.useState(false);

  const [showPrintSheet, setShowPrintSheet] = React.useState(false);

  const isPaid =
    selectedBill !== null &&
    (selectedBill.status === "PAID" || selectedBill.isLocked);
  const isSelectedOpdBill =
    selectedBill !== null && selectedBill.billKind === "OPD";
  const showManualAddCharge = !isPaid && !isOpdOnlyHospital && !isSelectedOpdBill;

  const allowedManualCategories = React.useMemo(
    () =>
      MANUAL_BILL_CATEGORIES.filter((c) => {
        if (c.category === "BED" && !hasBedBooking && !hasIcu) return false;
        if (c.category === "OT" && !hasOt) return false;
        return true;
      }),
    [hasBedBooking, hasIcu, hasOt]
  );

  const refreshDashboard = React.useCallback(async (): Promise<void> => {
    const res = await fetch("/api/receptionist/bills", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      pendingPatients: PendingBillPatientOption[];
      paidBills: BillSummaryRow[];
      settings: BillSettingsView;
    };
    setPendingPatients(json.pendingPatients);
    setPaidBills(json.paidBills);
    setSettings(json.settings);
  }, []);

  function syncBillInputs(bill: BillDetailView): void {
    setDiscountType(bill.discountType);
    setDiscountValue(String(bill.discountValue));
    setPayAmount(bill.balanceAmount > 0 ? String(bill.balanceAmount) : "");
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

  async function openPendingPatientBill(
    target: PendingBillPatientOption
  ): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setLoadingBill(true);
    try {
      const payload =
        target.billKind === "OT" && target.otBookingId
          ? { otBookingId: target.otBookingId }
          : target.billKind === "OPD" && target.appointmentId
            ? { appointmentId: target.appointmentId }
            : { bedBookingId: target.bedBookingId };
      const res = await fetch("/api/receptionist/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Unable to load pending bill.");
        return;
      }
      setSelectedBill(json.bill);
      syncBillInputs(json.bill);
      await refreshDashboard();
    } catch {
      setError("Network error while opening pending bill.");
    } finally {
      setLoadingBill(false);
    }
  }

  async function openPaidBill(billId: string): Promise<void> {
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
      syncBillInputs(json.bill);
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
      syncBillInputs(json.bill);
      setSuccessMsg(
        json.addedCount && json.addedCount > 0
          ? `Synced ${json.addedCount} new charge(s) from hospital records.`
          : "All charges from hospital records are already up to date."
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
      syncBillInputs(json.bill);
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
      syncBillInputs(json.bill);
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
      syncBillInputs(json.bill);
      await refreshDashboard();
    } catch {
      setError("Network error while deleting item.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleApplyDiscount(): Promise<void> {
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
        setError(json.error ?? "Unable to apply discount.");
        return;
      }
      setSelectedBill(json.bill);
      syncBillInputs(json.bill);
      setSuccessMsg("Discount applied and bill totals updated.");
      await refreshDashboard();
    } catch {
      setError("Network error while applying discount.");
    } finally {
      setBusyAction(null);
    }
  }

  function handleOpenGateway(): void {
    if (!selectedBill) return;
    setError(null);
    const amountNum = Number(payAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError("Enter a valid payment amount greater than ₹0.");
      return;
    }
    setGatewayOpen(true);
  }

  async function handleCompleteGatewayPayment(
    overrideAmount?: number
  ): Promise<void> {
    if (!selectedBill) return;
    const amountNum =
      overrideAmount !== undefined ? overrideAmount : Number(payAmount);
    if (
      overrideAmount === undefined &&
      (!Number.isFinite(amountNum) || amountNum <= 0)
    ) {
      setError("Enter a valid payment amount greater than ₹0.");
      return;
    }
    setError(null);
    setSuccessMsg(null);
    setBusyAction("payment");
    try {
      const gatewayRef = `PG-${Date.now().toString().slice(-8)}`;
      const res = await fetch(
        `/api/receptionist/bills/${selectedBill.id}/payments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: Math.max(0, amountNum),
            mode: payMode,
            isAdvance: false,
            referenceNo: gatewayRef,
            notes: `Paid via Payment Gateway (${payMode})`,
          }),
        }
      );
      const json = (await res.json()) as {
        bill?: BillDetailView;
        error?: string;
      };
      if (!res.ok || !json.bill) {
        setError(json.error ?? "Payment gateway transaction failed.");
        return;
      }
      setSelectedBill(json.bill);
      syncBillInputs(json.bill);
      setGatewayOpen(false);
      setSuccessMsg(
        json.bill.status === "PAID"
          ? `Bill ${json.bill.billNumber} marked PAID (${formatInr(amountNum)} via ${payMode}) and moved to Recent Bills.`
          : `Payment of ${formatInr(amountNum)} completed via ${payMode} (Ref: ${gatewayRef}). Remaining due: ${formatInr(json.bill.balanceAmount)}.`
      );
      await refreshDashboard();
      router.refresh();
    } catch {
      setError("Network error while processing payment.");
    } finally {
      setBusyAction(null);
    }
  }

  function handlePrint(): void {
    setShowPrintSheet(true);
    setTimeout(() => window.print(), 100);
  }

  const payablePreview = Number(payAmount) || 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="editorial-heading">Billing</h1>
          <p className="text-sm text-[#475569]">
            {billingMode === "OPD_ONLY" ? (
              <>
                Completed OPD consultations automatically appear in{" "}
                <strong>Pending Bills</strong> with the doctor consultancy fee
                due and dispensed medicines shown as{" "}
                <strong>Paid (View Only)</strong>.
              </>
            ) : billingMode === "ICU_ONLY" ? (
              <>
                Completed OPD consultations and discharged ICU admissions appear
                in <strong>Pending Bills</strong> with exact ICU admission
                timestamps and read-only pharmacy payments.
              </>
            ) : (
              <>
                Discharged patients automatically appear in{" "}
                <strong>Pending Bills</strong> with bed stay days
                {hasIcu ? " (including timestamped ICU transfers)" : ""},
                nursing, doctor consultancy fees, and pharmacy dispatches. Paid
                bills move to <strong>Recent Bills</strong>.
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedBill && (
            <>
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
            </>
          )}
          <Link
            href="/receptionist/bill-settings"
            aria-label="Bill Settings"
            title="Bill Settings"
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/85 bg-white/75 text-[#334155] shadow-xs backdrop-blur-md transition-colors hover:border-[#00685F]/45 hover:bg-[#E6F4F1] hover:text-[#00685F]"
          >
            <Settings className="size-4" />
          </Link>
        </div>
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
        {/* Left Sidebar: Pending Bills (Discharged Only) + Recent Bills (Paid Only) */}
        <aside className="space-y-4 lg:col-span-4">
          <section className="glass-card space-y-3 p-4">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-[#0F172A]">
              <BedDouble className="size-4 text-[#00685F]" />
              Pending Bills ({pendingPatients.length})
            </h2>
            {pendingPatients.length === 0 ? (
              <p className="py-3 text-xs text-[#475569]">
                {billingMode === "OPD_ONLY" ? (
                  <>
                    No pending bills. Completed consultations appear here
                    automatically with consultancy fee due.
                  </>
                ) : (
                  <>
                    No pending bills. When a patient is discharged
                    {hasBedBooking ? (
                      <>
                        {" "}
                        in <strong>Bed Booking</strong>
                      </>
                    ) : null}
                    {hasIcu ? (
                      <>
                        {hasBedBooking ? " or " : " in "}
                        <strong>Emergency &amp; ICU</strong>
                      </>
                    ) : null}
                    , they automatically appear here for billing.
                  </>
                )}
              </p>
            ) : (
              <div className="space-y-2">
                {pendingPatients.map((adm) => {
                  const key =
                    adm.billKind === "OT"
                      ? `ot:${adm.otBookingId}`
                      : adm.billKind === "OPD"
                        ? `opd:${adm.appointmentId}`
                        : `ipd:${adm.bedBookingId}`;
                  const isActive =
                    adm.billKind === "OT"
                      ? selectedBill?.otBookingId === adm.otBookingId
                      : adm.billKind === "OPD"
                        ? selectedBill?.appointmentId === adm.appointmentId
                        : selectedBill?.bedBookingId === adm.bedBookingId;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void openPendingPatientBill(adm)}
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
                        <div className="flex shrink-0 items-center gap-1">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[9px] font-bold text-[#334155]">
                            {adm.billKind === "OT"
                              ? "OT"
                              : adm.billKind === "OPD"
                                ? "OPD"
                                : adm.wardType === "ICU"
                                  ? "ICU"
                                  : "BED"}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-900">
                            PENDING
                          </span>
                        </div>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#475569]">
                        {adm.billKind === "OPD"
                          ? "OPD Consultation"
                          : `${adm.bedNumber} · ${adm.wardLabel}`}
                        {adm.doctorName ? ` · ${adm.doctorName}` : ""}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-[#00685F]">
                        {adm.existingBillNumber ?? adm.bookingNumber}
                        {adm.actualDischargeDate
                          ? ` · ${adm.billKind === "OT" ? "Surgery" : adm.billKind === "OPD" ? "Visited" : "Discharged"} ${new Date(
                              adm.actualDischargeDate
                            ).toLocaleDateString("en-IN", {
                              day: "2-digit",
                              month: "short",
                            })}`
                          : ""}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="glass-card space-y-2.5 p-4">
            <h2 className="text-sm font-extrabold text-[#0F172A]">
              Recent Bills ({paidBills.length})
            </h2>
            {paidBills.length === 0 ? (
              <p className="text-xs text-[#475569]">
                No paid bills yet. Completed payments appear here.
              </p>
            ) : (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {paidBills.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => void openPaidBill(b.id)}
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
                      <span className="rounded-full bg-[#00685F] px-2 py-0.5 font-mono text-[9px] font-bold text-white">
                        PAID
                      </span>
                    </div>
                    <p className="truncate font-semibold text-[#334155]">
                      {b.patientName}
                    </p>
                    <p className="font-mono text-[10px] text-[#475569]">
                      Total: {formatInr(b.grandTotal)} · Paid:{" "}
                      {formatInr(b.paidAmount)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Main Right Workspace: Patient Header -> 1. Charge Line Items -> 2. Grand Total / Paid / Due -> 3. Payments (Pay) */}
        <section className="space-y-5 lg:col-span-8">
          {loadingBill ? (
            <div className="glass-card flex items-center justify-center gap-2 py-20 text-sm text-[#475569]">
              <Loader2 className="size-4 animate-spin text-[#00685F]" />
              Loading bill &amp; hospital charges...
            </div>
          ) : !selectedBill ? (
            <div className="glass-card flex flex-col items-center justify-center gap-2 px-6 py-20 text-center">
              <FileCheck2 className="size-8 text-[#00685F]" />
              <p className="text-base font-extrabold text-[#0F172A]">
                Select a pending or paid bill
              </p>
              <p className="max-w-md text-xs text-[#475569]">
                Select a discharged patient from <strong>Pending Bills</strong>{" "}
                to review charges and accept payment, or click any completed
                invoice in <strong>Recent Bills</strong>.
              </p>
            </div>
          ) : (
            <>
              {/* Compact Bill & Patient Identity Header */}
              <div className="glass-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#0F172A]">
                        {selectedBill.billNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          selectedBill.status === "PAID"
                            ? "bg-[#00685F] text-white"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {selectedBill.status}
                      </span>
                    </div>
                    <p className="mt-1 text-base font-extrabold text-[#0F172A]">
                      {selectedBill.patient.name}{" "}
                      <span className="font-mono text-xs font-normal text-[#475569]">
                        ({selectedBill.patient.uid})
                      </span>
                    </p>
                    <p className="text-xs text-[#475569]">
                      {selectedBill.billKind === "OPD"
                        ? "OPD Consultation"
                        : selectedBill.bedLabel ??
                          (selectedBill.billKind === "OT"
                            ? "Operation Theater"
                            : "Inpatient")}{" "}
                      · Doctor: {selectedBill.doctorName ?? "—"} ·{" "}
                      {selectedBill.billKind === "OT"
                        ? "OT Ref"
                        : selectedBill.billKind === "OPD"
                          ? "Visit"
                          : "Admission"}
                      : {selectedBill.admissionNumber ?? "—"}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!isPaid && (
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
              </div>

              {/* 1. Charge Line Items FIRST */}
              <div className="glass-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#0F172A]">
                    Charge Line Items ({selectedBill.items.length})
                  </h3>
                  {!isPaid && (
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
                        onClick={() => void handleApplyDiscount()}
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
                        {!isPaid && (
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
                              {item.code === "ICU-01" && (
                                <span className="rounded-full border border-[#E11D48]/35 bg-[#FFE4E6] px-2 py-0.5 font-mono text-[10px] font-bold text-[#881337]">
                                  ICU Stay
                                </span>
                              )}
                              {item.category === "DOCTOR_FEE" &&
                                item.sourceRef?.startsWith("auto:opddoc:") && (
                                  <span className="rounded-full border border-amber-400/60 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                                    OPD Consultancy Due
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
                          {!isPaid && (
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

                {/* Manual Add Charge Row (Hidden for OPD-only clinics & OPD bills) */}
                {showManualAddCharge && (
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
                      {allowedManualCategories.map((c) => (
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

              {/* 2. Grand Total, Paid & Balance Due SECOND */}
              <div className="glass-card space-y-4 p-5">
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
                      Paid
                      {selectedBill.pharmacyPaid > 0
                        ? ` (Pharm: ${formatInr(selectedBill.pharmacyPaid)})`
                        : ""}
                    </p>
                    <p className="font-mono text-lg font-extrabold text-[#00685F]">
                      {formatInr(selectedBill.paidAmount)}
                    </p>
                  </div>
                  <div className="glass-inset p-3">
                    <p className="text-[10px] font-bold text-[#475569] uppercase">
                      Balance Due
                    </p>
                    <p
                      className={`font-mono text-lg font-extrabold ${
                        selectedBill.balanceAmount <= 0
                          ? "text-[#00685F]"
                          : "text-[#B45309]"
                      }`}
                    >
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
              </div>

              {/* 3. Payments Section LAST (Pay -> Payment Gateway -> Auto-Marked PAID) */}
              <div className="glass-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#0F172A]">
                    <Wallet className="size-4 text-[#00685F]" />
                    Payments
                  </h3>
                  {isPaid ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00685F] px-3 py-1 text-xs font-bold text-white">
                      <CheckCircle2 className="size-3.5" />
                      PAID — ₹0.00 Due
                    </span>
                  ) : (
                    <span className="font-mono text-xs font-bold text-[#B45309]">
                      Pending Balance: {formatInr(selectedBill.balanceAmount)}
                    </span>
                  )}
                </div>

                {!isPaid && selectedBill.balanceAmount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#00685F]/25 bg-[#E6F4F1]/45 p-4">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold tracking-wide text-[#475569] uppercase">
                          Amount to Pay (₹)
                        </span>
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          className="glass-input h-10 w-36 px-3 font-mono text-sm font-bold"
                        />
                      </label>

                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold tracking-wide text-[#475569] uppercase">
                          Payment Mode
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: "UPI", label: "UPI" },
                              { id: "CARD", label: "Card" },
                              { id: "CASH", label: "Cash" },
                              { id: "INSURANCE", label: "Insurance" },
                            ] as const
                          ).map((mode) => (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => setPayMode(mode.id)}
                              className={`h-10 rounded-full border px-3.5 text-xs font-bold transition-all ${
                                payMode === mode.id
                                  ? "border-[#00685F] bg-[#00685F] text-white"
                                  : "border-slate-300/80 bg-white/80 text-[#334155] hover:bg-white"
                              }`}
                            >
                              {mode.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyAction !== null || payablePreview <= 0}
                      onClick={handleOpenGateway}
                      className="glass-btn-solid h-11 px-6 text-sm"
                    >
                      <CreditCard className="size-4" />
                      Pay {payablePreview > 0 ? formatInr(payablePreview) : ""}
                    </button>
                  </div>
                )}

                {!isPaid && selectedBill.balanceAmount <= 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#00685F]/25 bg-[#E6F4F1]/55 p-4 text-xs">
                    <p className="font-semibold text-[#003732]">
                      Balance due is ₹0.00. Confirm to mark this bill as{" "}
                      <strong>PAID</strong> and move it to Recent Bills.
                    </p>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleCompleteGatewayPayment(0)}
                      className="glass-btn-solid h-10 px-5 text-xs"
                    >
                      {busyAction === "payment" ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <>
                          <CheckCircle2 className="size-3.5" />
                          Mark as Paid
                        </>
                      )}
                    </button>
                  </div>
                )}

                {selectedBill.payments.length > 0 && (
                  <div className="space-y-1.5 text-xs">
                    <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
                      Completed Payments ({selectedBill.payments.length})
                    </p>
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
            </>
          )}
        </section>
      </div>

      {/* Printable A4 Sheet (visible when toggled OR always when printing) */}
      {selectedBill && (
        <div className={showPrintSheet ? "block" : "hidden print:block"}>
          <PrintableBill bill={selectedBill} />
        </div>
      )}

      {/* Payment Gateway Checkout Modal */}
      <Dialog
        open={gatewayOpen}
        onOpenChange={(open) => {
          if (!open && busyAction !== "payment") {
            setGatewayOpen(false);
          }
        }}
      >
        <DialogContent className="rounded-3xl bg-white p-6 sm:max-w-md">
          {selectedBill && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-[#0F172A]">
                  <span className="flex size-8 items-center justify-center rounded-full bg-[#E6F4F1] text-[#00685F]">
                    <CreditCard className="size-4" />
                  </span>
                  Payment Gateway Checkout
                </DialogTitle>
                <DialogDescription className="text-xs text-[#475569]">
                  Secure payment gateway for{" "}
                  <strong className="text-[#0F172A]">
                    {selectedBill.patient.name}
                  </strong>{" "}
                  (<span className="font-mono">{selectedBill.billNumber}</span>)
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2 rounded-2xl border border-[#00685F]/25 bg-[#E6F4F1]/55 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#475569]">
                    Payable Amount
                  </span>
                  <span className="font-mono text-xl font-extrabold text-[#0F172A]">
                    {formatInr(payablePreview)}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-[#00685F]/15 pt-2">
                  <span className="font-bold text-[#475569]">
                    Selected Method
                  </span>
                  <span className="rounded-full bg-[#00685F] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                    {payMode}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[11px] text-[#475569]">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
                <p>
                  <strong className="text-[#0F172A]">
                    Payment Gateway Integration Point:
                  </strong>{" "}
                  Live payment gateway (Razorpay / UPI / Card) will be connected
                  here. Once full payment completes, the bill automatically
                  becomes <strong>PAID</strong> and moves to{" "}
                  <strong>Recent Bills</strong>.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busyAction === "payment"}
                  onClick={() => setGatewayOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={busyAction === "payment" || payablePreview <= 0}
                  onClick={() => void handleCompleteGatewayPayment()}
                  className="bg-[#00685F] text-white hover:bg-[#00524B]"
                >
                  {busyAction === "payment" ? (
                    <>
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    `Pay ${formatInr(payablePreview)}`
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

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
    </div>
  );
}
