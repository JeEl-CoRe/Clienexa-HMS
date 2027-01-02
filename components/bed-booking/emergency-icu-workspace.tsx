"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardList,
  HeartPulse,
  LayoutGrid,
  Loader2,
  LogOut,
  Search,
  Settings,
  UserPlus,
  XCircle,
} from "lucide-react";
import { LiveSyncBadge } from "@/components/layout/live-sync-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import { sanitizePhoneInput } from "@/lib/phone";
import type {
  BedBookingDashboardPayload,
  BedBookingView,
  PhysicalBedView,
} from "@/lib/services/bed-bookings";

interface EmergencyIcuWorkspaceProps {
  hospitalName: string;
  initialData: BedBookingDashboardPayload;
  hasBedBooking?: boolean;
}

type IcuWorkspaceTab = "DIRECT_ICU" | "ACTIVE_ICU" | "ICU_AVAILABILITY";

type ModalAction =
  | { kind: "TRANSFER"; booking: BedBookingView }
  | { kind: "DISCHARGE"; booking: BedBookingView }
  | { kind: "CANCEL"; booking: BedBookingView };

function formatShortDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function statusBadgeClass(status: BedBookingView["status"]): string {
  switch (status) {
    case "OCCUPIED":
      return "border-[#00685F]/35 bg-[#E6F4F1]/90 text-[#003732]";
    case "BOOKED":
      return "border-sky-500/35 bg-sky-50/90 text-sky-900";
    case "TRANSFERRED":
      return "border-indigo-400/40 bg-indigo-50/90 text-indigo-900";
    case "DISCHARGED":
      return "border-slate-300 bg-white/80 text-[#334155]";
    case "CANCELLED":
      return "border-[#E11D48]/35 bg-[#FFE4E6]/85 text-[#881337]";
  }
}

export function EmergencyIcuWorkspace({
  hospitalName,
  initialData,
  hasBedBooking = true,
}: EmergencyIcuWorkspaceProps): React.JSX.Element {
  void hospitalName;
  const router = useRouter();
  const [data, setData] =
    React.useState<BedBookingDashboardPayload>(initialData);
  const [activeTab, setActiveTab] =
    React.useState<IcuWorkspaceTab>("DIRECT_ICU");
  const [bookingSubTab, setBookingSubTab] = React.useState<
    "ACTIVE" | "HISTORY"
  >("ACTIVE");
  const [bedStatusFilter, setBedStatusFilter] = React.useState<
    "ALL" | "AVAILABLE" | "OCCUPIED" | "MAINTENANCE"
  >("ALL");

  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Direct manual ICU admission state
  const [patientMode, setPatientMode] = React.useState<"new" | "existing">(
    "new"
  );
  const [patientSearch, setPatientSearch] = React.useState("");
  const [patientId, setPatientId] = React.useState(
    initialData.patients[0]?.id ?? ""
  );
  const [newName, setNewName] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [newAge, setNewAge] = React.useState("");
  const [newGender, setNewGender] = React.useState<"Male" | "Female" | "Other">(
    "Male"
  );
  const [bedId, setBedId] = React.useState("");
  const [doctorId, setDoctorId] = React.useState(
    initialData.doctors[0]?.id ?? ""
  );
  const [priority, setPriority] = React.useState<"CRITICAL" | "HIGH">(
    "CRITICAL"
  );
  const [reason, setReason] = React.useState("");
  const [notes, setNotes] = React.useState("");

  // Transfer / Discharge / Cancel modal state
  const [modalAction, setModalAction] = React.useState<ModalAction | null>(
    null
  );
  const [targetBedId, setTargetBedId] = React.useState("");
  const [actionNotes, setActionNotes] = React.useState("");
  const [actionBusy, setActionBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const syncDashboard = React.useCallback(async (): Promise<void> => {
    const res = await fetch("/api/bed-bookings", { cache: "no-store" });
    if (!res.ok) return;
    const next = (await res.json()) as BedBookingDashboardPayload & {
      hasIcu?: boolean;
    };
    if (next.hasIcu === false) {
      router.push(
        hasBedBooking ? "/receptionist/bed-booking" : "/receptionist"
      );
      return;
    }
    setData(next);
  }, [hasBedBooking, router]);

  const { isSyncing, lastSyncedAt, syncNow } = useLiveSync({
    onSync: syncDashboard,
    intervalMs: 5000,
  });

  // All physical ICU beds
  const icuBeds = React.useMemo(
    () => data.beds.filter((b) => b.wardType === "ICU"),
    [data.beds]
  );

  const availableIcuBeds = React.useMemo(
    () => icuBeds.filter((b) => b.status === "AVAILABLE"),
    [icuBeds]
  );

  const occupiedIcuBedsCount = React.useMemo(
    () => icuBeds.filter((b) => b.status === "OCCUPIED").length,
    [icuBeds]
  );

  const effectiveBedId = React.useMemo(
    () => (availableIcuBeds.some((b) => b.id === bedId) ? bedId : ""),
    [availableIcuBeds, bedId]
  );

  const visibleIcuGrid = React.useMemo(
    () =>
      icuBeds.filter(
        (b) => bedStatusFilter === "ALL" || b.status === bedStatusFilter
      ),
    [icuBeds, bedStatusFilter]
  );

  // All ICU bookings (both direct admissions and patients transferred from normal beds to ICU)
  const icuBookings = React.useMemo(
    () => data.bookings.filter((b) => b.bed.wardType === "ICU"),
    [data.bookings]
  );

  const activeIcuBookings = React.useMemo(
    () =>
      icuBookings.filter(
        (b) => b.status === "BOOKED" || b.status === "OCCUPIED"
      ),
    [icuBookings]
  );

  const historyIcuBookings = React.useMemo(
    () =>
      icuBookings.filter(
        (b) => b.status !== "BOOKED" && b.status !== "OCCUPIED"
      ),
    [icuBookings]
  );

  const shownIcuBookings =
    bookingSubTab === "ACTIVE" ? activeIcuBookings : historyIcuBookings;

  const filteredPatients = React.useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return data.patients;
    return data.patients.filter((p) =>
      [p.name, p.phone ?? "", p.email].join(" ").toLowerCase().includes(q)
    );
  }, [data.patients, patientSearch]);

  // Transfer targets from ICU: another available ICU bed OR step-down to an available normal ward bed
  const transferTargets = React.useMemo(() => {
    if (!modalAction || modalAction.kind !== "TRANSFER") return [];
    return data.beds.filter(
      (b) =>
        b.status === "AVAILABLE" &&
        b.wardType !== "EMERGENCY" &&
        b.id !== modalAction.booking.bed.id
    );
  }, [data.beds, modalAction]);

  function openActionModal(action: ModalAction): void {
    setActionError(null);
    setActionNotes("");
    if (action.kind === "TRANSFER") {
      const firstOpen = data.beds.find(
        (b) =>
          b.status === "AVAILABLE" &&
          b.wardType !== "EMERGENCY" &&
          b.id !== action.booking.bed.id
      );
      setTargetBedId(firstOpen?.id ?? "");
    }
    setModalAction(action);
  }

  async function handleDirectIcuSubmit(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/receptionist/emergency-icu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientMode,
          patientId: patientMode === "existing" ? patientId : undefined,
          newPatient:
            patientMode === "new"
              ? {
                  name: newName,
                  phone: newPhone,
                  age: Number(newAge),
                  gender: newGender,
                }
              : undefined,
          bedId: effectiveBedId,
          doctorId: doctorId || undefined,
          priority,
          reason,
          notes,
        }),
      });
      const json = (await res.json()) as {
        booking?: BedBookingView;
        error?: string;
      };

      if (!res.ok || !json.booking) {
        setError(
          json.error ?? "Unable to admit patient to ICU. Please check the form."
        );
        return;
      }

      setSuccessMsg(
        `ICU bed ${json.booking.bed.bedNumber} booked immediately (${json.booking.bookingNumber}) for ${json.booking.patient.name} · Priority: ${json.booking.priority}.`
      );
      setBedId("");
      setReason("");
      setNotes("");
      if (patientMode === "new") {
        setNewName("");
        setNewPhone("");
        setNewAge("");
      }
      await syncDashboard();
      router.refresh();
    } catch {
      setError("Network error while booking ICU bed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmModalAction(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!modalAction) return;

    setActionError(null);
    setError(null);
    setSuccessMsg(null);
    setActionBusy(true);

    try {
      const id = modalAction.booking.id;
      const res =
        modalAction.kind === "TRANSFER"
          ? await fetch(`/api/bed-bookings/${id}/transfer`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ targetBedId, notes: actionNotes }),
            })
          : modalAction.kind === "DISCHARGE"
            ? await fetch(`/api/bed-bookings/${id}/discharge`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ notes: actionNotes }),
              })
            : await fetch(`/api/bed-bookings/${id}/cancel`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ notes: actionNotes }),
              });

      const json = (await res.json()) as {
        booking?: BedBookingView;
        error?: string;
      };

      if (!res.ok || !json.booking) {
        setActionError(json.error ?? "Action failed. Please try again.");
        return;
      }

      const b = json.booking;
      setSuccessMsg(
        modalAction.kind === "TRANSFER"
          ? b.bed.wardType === "ICU"
            ? `Patient ${b.patient.name} transferred from ${b.transferredFromBedNumber ?? "previous ICU bed"} to ${b.bed.bedNumber} (${b.bookingNumber}).`
            : `Patient ${b.patient.name} stepped down from ${b.transferredFromBedNumber ?? "ICU"} to ${b.bed.bedNumber} (${b.bed.wardTypeLabel}) — now listed under Bed Booking.`
          : modalAction.kind === "DISCHARGE"
            ? `Patient ${b.patient.name} discharged — ICU bed ${b.bed.bedNumber} is now AVAILABLE and Pending Bill generated.`
            : `Booking ${b.bookingNumber} cancelled — ICU bed ${b.bed.bedNumber} is now AVAILABLE.`
      );
      setModalAction(null);
      await syncDashboard();
      router.refresh();
    } catch {
      setActionError("Network error while updating ICU booking.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <LiveSyncBadge
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncNow={syncNow}
        label="Live ICU Board"
      />

      {/* Top-Right Settings Icon + ICU KPI Strip */}
      <section className="space-y-3 border-b border-slate-300/50 pb-6">
        <div className="flex items-center justify-end">
          <Link
            href="/receptionist/beds"
            aria-label="Bed Pricing & ICU Capacity Settings"
            title="Bed Pricing & ICU Capacity Settings"
            className="inline-flex size-9 items-center justify-center rounded-full border border-white/85 bg-white/75 text-[#334155] shadow-xs backdrop-blur-md transition-colors hover:border-[#00685F]/45 hover:bg-[#E6F4F1] hover:text-[#00685F]"
          >
            <Settings className="size-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Total ICU Beds
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#0F172A]">
              {icuBeds.length}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Available ICU
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#00685F]">
              {availableIcuBeds.length}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Occupied ICU
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#B45309]">
              {occupiedIcuBedsCount}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              ICU Active
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#E11D48]">
              {activeIcuBookings.length}
            </p>
          </div>
        </div>
      </section>

      {/* Horizontal Outline-Icon Slide Tabs */}
      <div className="border-b border-slate-300/50">
        <div
          role="tablist"
          aria-label="Emergency and ICU views"
          className="no-scrollbar flex items-center gap-6 overflow-x-auto pt-1 sm:gap-10"
        >
          {(
            [
              {
                id: "DIRECT_ICU",
                label: "Direct ICU Admission",
                count: availableIcuBeds.length,
                icon: HeartPulse,
              },
              {
                id: "ACTIVE_ICU",
                label: "Active ICU",
                count: activeIcuBookings.length,
                icon: ClipboardList,
              },
              {
                id: "ICU_AVAILABILITY",
                label: "ICU Availability",
                count: icuBeds.length,
                icon: LayoutGrid,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`group relative flex shrink-0 cursor-pointer flex-col items-center gap-1.5 px-1 pt-1 pb-3 transition-colors focus-visible:outline-none ${
                  isActive
                    ? "text-[#0F172A]"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <Icon
                  strokeWidth={isActive ? 2.1 : 1.6}
                  className={`size-6 transition-transform duration-150 group-hover:-translate-y-0.5 ${
                    isActive
                      ? "text-[#00685F]"
                      : "text-[#334155] group-hover:text-[#00685F]"
                  }`}
                />
                <span className="flex items-center gap-1.5 text-xs whitespace-nowrap">
                  <span
                    className={
                      isActive
                        ? "font-extrabold text-[#0F172A]"
                        : "font-medium text-[#475569]"
                    }
                  >
                    {tab.label}
                  </span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                      isActive
                        ? "bg-[#00685F]/15 text-[#003732]"
                        : "bg-white/65 text-[#64748B]"
                    }`}
                  >
                    {tab.count}
                  </span>
                </span>
                {isActive && (
                  <span className="absolute right-0 bottom-0 left-0 h-[3px] rounded-full bg-[#00685F]" />
                )}
              </button>
            );
          })}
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

      {/* Tab 1: Direct Manual ICU Admission */}
      {activeTab === "DIRECT_ICU" && (
        <form
          onSubmit={handleDirectIcuSubmit}
          className="glass-card space-y-5 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3.5">
            <div>
              <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
                Direct Emergency &amp; ICU Admission
              </h2>
              <p className="text-xs text-[#475569]">
                Manually register and admit an emergency patient straight into
                an available ICU bed.
              </p>
            </div>

            <div className="flex items-center gap-1.5 rounded-full border border-white/80 bg-white/40 p-1">
              <button
                type="button"
                onClick={() => setPatientMode("new")}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                  patientMode === "new"
                    ? "bg-[#00685F] text-white"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <UserPlus className="size-3.5" />
                Add New Patient
              </button>
              <button
                type="button"
                onClick={() => setPatientMode("existing")}
                className={`rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                  patientMode === "existing"
                    ? "bg-[#00685F] text-white"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                Existing Patient
              </button>
            </div>
          </div>

          {patientMode === "new" ? (
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#00685F]/20 bg-[#E6F4F1]/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <label
                  htmlFor="icu-new-name"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Patient Full Name *
                </label>
                <input
                  id="icu-new-name"
                  required
                  placeholder="e.g. Ramesh Kumar"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="glass-input h-10 w-full px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="icu-new-phone"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Phone Number *
                </label>
                <input
                  id="icu-new-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  title="Enter a 10-digit contact number (numbers only)"
                  required
                  placeholder="9876543210"
                  value={newPhone}
                  onChange={(e) =>
                    setNewPhone(sanitizePhoneInput(e.target.value))
                  }
                  className="glass-input h-10 w-full px-3 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="icu-new-age"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Age (Years) *
                </label>
                <input
                  id="icu-new-age"
                  type="number"
                  required
                  min={0}
                  max={130}
                  placeholder="45"
                  value={newAge}
                  onChange={(e) => setNewAge(e.target.value)}
                  className="glass-input h-10 w-full px-3 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="icu-new-gender"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Gender *
                </label>
                <select
                  id="icu-new-gender"
                  value={newGender}
                  onChange={(e) =>
                    setNewGender(e.target.value as "Male" | "Female" | "Other")
                  }
                  className="glass-input h-10 w-full px-3 text-xs"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="icu-patient-search"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Filter Patient List
                </label>
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-3 z-10 size-3.5 text-[#475569]" />
                  <input
                    id="icu-patient-search"
                    placeholder="Search by patient name or phone..."
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    className="glass-input h-10 w-full pr-3 pl-9 text-xs"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="icu-patient"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Patient *
                </label>
                <select
                  id="icu-patient"
                  required
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  className="glass-input h-10 w-full px-3 text-xs"
                >
                  <option value="">Select a patient...</option>
                  {filteredPatients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.phone ? ` · ${p.phone}` : ""}
                      {p.isWalkIn ? " (Walk-In)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* ICU Bed, Attending Doctor & Priority */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <label
                htmlFor="icu-bed"
                className="text-xs font-bold text-[#0F172A]"
              >
                Available ICU Bed * ({availableIcuBeds.length}/{icuBeds.length}{" "}
                open)
              </label>
              <select
                id="icu-bed"
                required
                value={effectiveBedId}
                onChange={(e) => setBedId(e.target.value)}
                className="glass-input h-10 w-full px-3 font-mono text-xs"
              >
                <option value="">
                  {availableIcuBeds.length > 0
                    ? "Select available ICU bed..."
                    : "No ICU beds available"}
                </option>
                {icuBeds.map((b) => (
                  <option
                    key={b.id}
                    value={b.id}
                    disabled={b.status !== "AVAILABLE"}
                  >
                    {b.bedNumber} · ₹{b.pricePerDay}/day — {b.status}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="icu-doctor"
                className="text-xs font-bold text-[#0F172A]"
              >
                Attending Doctor (Optional)
              </label>
              <select
                id="icu-doctor"
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="glass-input h-10 w-full px-3 text-xs"
              >
                <option value="">Assign later / Any available doctor</option>
                {data.doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.specialization})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-bold text-[#0F172A]">
                Priority *
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPriority("CRITICAL")}
                  className={`h-10 rounded-full border text-xs font-bold transition-all ${
                    priority === "CRITICAL"
                      ? "border-[#E11D48] bg-[#E11D48] text-white shadow-sm"
                      : "border-white/80 bg-white/50 text-[#881337]"
                  }`}
                >
                  Critical
                </button>
                <button
                  type="button"
                  onClick={() => setPriority("HIGH")}
                  className={`h-10 rounded-full border text-xs font-bold transition-all ${
                    priority === "HIGH"
                      ? "border-amber-600 bg-amber-600 text-white shadow-sm"
                      : "border-white/80 bg-white/50 text-amber-900"
                  }`}
                >
                  High
                </button>
              </div>
            </div>
          </div>

          {/* Reason & Clinical Notes */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="icu-reason"
                className="text-xs font-bold text-[#0F172A]"
              >
                Emergency / ICU Reason *
              </label>
              <input
                id="icu-reason"
                required
                placeholder="e.g. Acute cardiac distress, respiratory support, trauma stabilization"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="glass-input h-10 w-full px-3 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="icu-notes"
                className="text-xs font-bold text-[#0F172A]"
              >
                Clinical / Desk Notes (optional)
              </label>
              <input
                id="icu-notes"
                placeholder="Ventilator support, oxygen requirement, attendant contact..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="glass-input h-10 w-full px-3 text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={
                submitting ||
                availableIcuBeds.length === 0 ||
                !effectiveBedId ||
                (patientMode === "existing" && !patientId)
              }
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#E11D48] px-6 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#BE123C] disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Admitting to ICU...
                </>
              ) : (
                <>
                  <HeartPulse className="size-4" />
                  Book ICU Bed Immediately
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Tab 2: Active & History ICU Admissions (Direct + Transferred from Normal Beds) */}
      {activeTab === "ACTIVE_ICU" && (
        <section className="glass-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
            <div>
              <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
                ICU Patients ({activeIcuBookings.length} Active)
              </h2>
              <p className="text-xs text-[#475569]">
                Includes direct manual ICU admissions and patients transferred
                from normal beds in Bed Booking.
              </p>
            </div>
            <div className="flex gap-1.5 rounded-full border border-white/80 bg-white/40 p-1">
              <button
                type="button"
                onClick={() => setBookingSubTab("ACTIVE")}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                  bookingSubTab === "ACTIVE"
                    ? "bg-white/90 text-[#0F172A] shadow-sm"
                    : "text-[#475569]"
                }`}
              >
                Active ({activeIcuBookings.length})
              </button>
              <button
                type="button"
                onClick={() => setBookingSubTab("HISTORY")}
                className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                  bookingSubTab === "HISTORY"
                    ? "bg-white/90 text-[#0F172A] shadow-sm"
                    : "text-[#475569]"
                }`}
              >
                History ({historyIcuBookings.length})
              </button>
            </div>
          </div>

          {shownIcuBookings.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#475569]">
              {bookingSubTab === "ACTIVE"
                ? "No active ICU patients right now."
                : "No transferred, discharged, or cancelled ICU admissions yet."}
            </p>
          ) : (
            <div className="space-y-3">
              {shownIcuBookings.map((b) => {
                const isActive =
                  b.status === "BOOKED" || b.status === "OCCUPIED";
                return (
                  <div
                    key={b.id}
                    className="glass-inset flex flex-col justify-between gap-4 p-4 lg:flex-row lg:items-center"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#0F172A]">
                          {b.bookingNumber}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusBadgeClass(
                            b.status
                          )}`}
                        >
                          {b.status}
                        </span>
                        <span className="rounded-full border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#881337]">
                          ICU{b.priority ? ` · ${b.priority}` : ""}
                        </span>
                        <span className="rounded-full border border-[#00685F]/30 bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
                          {b.bed.bedNumber} · ICU
                        </span>
                        {b.transferredFromBedNumber && (
                          <span className="rounded-full border border-indigo-400/40 bg-indigo-50/90 px-2.5 py-0.5 font-mono text-[10px] font-bold text-indigo-900">
                            Transferred from {b.transferredFromBedNumber}
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-bold text-[#0F172A]">
                        {b.patient.name}
                        {b.patient.phone ? (
                          <span className="ml-2 font-mono text-xs font-normal text-[#475569]">
                            {b.patient.phone}
                          </span>
                        ) : null}
                      </p>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#475569]">
                        <span>
                          <strong>Reason:</strong> {b.reason}
                        </span>
                        {b.doctor && (
                          <span>
                            <strong>Doctor:</strong> {b.doctor.name}
                          </span>
                        )}
                        <span>
                          <strong>Admitted:</strong>{" "}
                          {formatShortDate(b.admissionDate)}
                        </span>
                        {b.actualDischargeDate && (
                          <span>
                            <strong>Discharged:</strong>{" "}
                            {formatShortDate(b.actualDischargeDate)}
                          </span>
                        )}
                        <span>
                          <strong>Booked by:</strong> {b.bookedByName}
                        </span>
                      </div>
                    </div>

                    {isActive && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openActionModal({ kind: "TRANSFER", booking: b })
                          }
                          className="glass-btn-secondary inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                        >
                          <ArrowLeftRight className="size-3.5 text-[#00685F]" />
                          Transfer
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openActionModal({ kind: "DISCHARGE", booking: b })
                          }
                          className="glass-btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
                        >
                          <LogOut className="size-3.5" />
                          Discharge
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openActionModal({ kind: "CANCEL", booking: b })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3.5 text-xs font-bold text-[#881337] transition-colors hover:bg-[#FECDD3]"
                        >
                          <XCircle className="size-3.5" />
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Live ICU Bed Availability Dashboard */}
      {activeTab === "ICU_AVAILABILITY" && (
        <section className="glass-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
            <div>
              <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
                ICU Bed Availability ({visibleIcuGrid.length} ICU Beds)
              </h2>
              <p className="text-xs text-[#475569]">
                Green = Available · Amber = Occupied · Click an available ICU
                bed to open Direct ICU Admission with it pre-selected.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(["ALL", "AVAILABLE", "OCCUPIED", "MAINTENANCE"] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setBedStatusFilter(st)}
                    className={`px-3 py-1 text-xs ${
                      bedStatusFilter === st
                        ? "glass-pill-active"
                        : "glass-pill-idle"
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {visibleIcuGrid.map((bed: PhysicalBedView) => {
              const isAvailable = bed.status === "AVAILABLE";
              const isSelected = effectiveBedId === bed.id;

              return (
                <button
                  key={bed.id}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => {
                    setBedId(bed.id);
                    setActiveTab("DIRECT_ICU");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-all ${
                    isSelected
                      ? "border-[#00685F] bg-[#00685F] text-white shadow-md"
                      : isAvailable
                        ? "border-[#00685F]/30 bg-[#E6F4F1]/75 text-[#003732] hover:border-[#00685F] hover:bg-[#E6F4F1]"
                        : bed.status === "OCCUPIED"
                          ? "cursor-default border-amber-400/50 bg-amber-50/90 text-amber-950"
                          : "cursor-default border-slate-300 bg-slate-100/80 text-slate-600"
                  }`}
                >
                  <span className="font-mono text-xs font-extrabold">
                    {bed.bedNumber}
                  </span>
                  <span className="text-[10px] font-bold opacity-85">ICU</span>
                  {bed.activeBooking ? (
                    <span className="w-full truncate text-[10px] font-medium">
                      {bed.activeBooking.patientName}
                    </span>
                  ) : (
                    <span className="font-mono text-[9px] font-bold uppercase opacity-80">
                      {bed.status}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Transfer / Discharge / Cancel Modal */}
      <Dialog
        open={modalAction !== null}
        onOpenChange={(open) => {
          if (!open) {
            setModalAction(null);
            setActionError(null);
          }
        }}
      >
        <DialogContent className="rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl backdrop-blur-2xl sm:max-w-md">
          {modalAction && (
            <form onSubmit={handleConfirmModalAction} className="space-y-4">
              <DialogHeader>
                <DialogTitle className="text-base font-extrabold text-[#0F172A]">
                  {modalAction.kind === "TRANSFER"
                    ? `Transfer ICU Patient — ${modalAction.booking.bed.bedNumber}`
                    : modalAction.kind === "DISCHARGE"
                      ? `Discharge ICU Patient — ${modalAction.booking.bed.bedNumber}`
                      : `Cancel ICU Booking — ${modalAction.booking.bookingNumber}`}
                </DialogTitle>
                <DialogDescription className="text-xs text-[#475569]">
                  Patient:{" "}
                  <strong className="text-[#0F172A]">
                    {modalAction.booking.patient.name}
                  </strong>{" "}
                  ({modalAction.booking.bookingNumber})
                </DialogDescription>
              </DialogHeader>

              {actionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3 py-2 text-xs font-bold text-[#881337]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              {modalAction.kind === "TRANSFER" && (
                <div className="space-y-1">
                  <label
                    htmlFor="icu-transfer-target-bed"
                    className="text-xs font-bold text-[#0F172A]"
                  >
                    Select Target Bed (Another ICU or Step-Down Normal Bed) *
                  </label>
                  <select
                    id="icu-transfer-target-bed"
                    required
                    value={targetBedId}
                    onChange={(e) => setTargetBedId(e.target.value)}
                    className="glass-input h-10 w-full px-3 font-mono text-xs"
                  >
                    <option value="">Choose an available bed...</option>
                    {transferTargets.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bedNumber} · {b.wardTypeLabel} (₹{b.pricePerDay}/day)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="icu-modal-action-notes"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Notes (optional)
                </label>
                <Textarea
                  id="icu-modal-action-notes"
                  rows={3}
                  placeholder={
                    modalAction.kind === "TRANSFER"
                      ? "Reason for transfer or step-down..."
                      : modalAction.kind === "DISCHARGE"
                        ? "Discharge summary / recovery note..."
                        : "Reason for cancellation..."
                  }
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  className="rounded-xl text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalAction(null)}
                  disabled={actionBusy}
                  className="rounded-full text-xs"
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  disabled={
                    actionBusy ||
                    (modalAction.kind === "TRANSFER" && !targetBedId)
                  }
                  className={`rounded-full text-xs font-bold text-white ${
                    modalAction.kind === "CANCEL"
                      ? "bg-[#E11D48] hover:bg-[#BE123C]"
                      : "bg-[#00685F] hover:bg-[#00524B]"
                  }`}
                >
                  {actionBusy ? (
                    <>
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : modalAction.kind === "TRANSFER" ? (
                    "Confirm Transfer"
                  ) : modalAction.kind === "DISCHARGE" ? (
                    "Confirm Discharge"
                  ) : (
                    "Confirm Cancel"
                  )}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
