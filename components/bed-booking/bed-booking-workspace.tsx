"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  BedDouble,
  CheckCircle2,
  Loader2,
  LogOut,
  Search,
  Siren,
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
import type {
  BedBookingDashboardPayload,
  BedBookingView,
  PhysicalBedView,
} from "@/lib/services/bed-bookings";

interface BedBookingWorkspaceProps {
  mode: "RECEPTIONIST" | "DOCTOR";
  hospitalName: string;
  initialData: BedBookingDashboardPayload;
  hasIcu?: boolean;
}

const ROUTINE_WARDS = [
  { value: "GENERAL", label: "General" },
  { value: "SEMI_PRIVATE", label: "Semi-Private" },
  { value: "PRIVATE", label: "Private" },
  { value: "ICU", label: "ICU" },
] as const;

const EMERGENCY_WARDS = [
  { value: "EMERGENCY", label: "Emergency" },
  { value: "ICU", label: "ICU" },
] as const;

const ALL_WARD_FILTERS = [
  { value: "ALL", label: "All Wards" },
  { value: "GENERAL", label: "General" },
  { value: "SEMI_PRIVATE", label: "Semi-Private" },
  { value: "PRIVATE", label: "Private" },
  { value: "ICU", label: "ICU" },
  { value: "EMERGENCY", label: "Emergency" },
] as const;

type ModalAction =
  | { kind: "TRANSFER"; booking: BedBookingView }
  | { kind: "DISCHARGE"; booking: BedBookingView }
  | { kind: "CANCEL"; booking: BedBookingView };

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDatePlusDays(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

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

export function BedBookingWorkspace({
  mode,
  hospitalName,
  initialData,
  hasIcu = true,
}: BedBookingWorkspaceProps): React.JSX.Element {
  const router = useRouter();
  const isDoctor = mode === "DOCTOR";
  const [icuEnabled, setIcuEnabled] = React.useState<boolean>(hasIcu);

  const [data, setData] =
    React.useState<BedBookingDashboardPayload>(initialData);
  const [wardFilter, setWardFilter] = React.useState<string>(
    isDoctor ? "EMERGENCY" : "ALL"
  );
  const [bedStatusFilter, setBedStatusFilter] = React.useState<
    "ALL" | "AVAILABLE" | "OCCUPIED" | "MAINTENANCE"
  >("ALL");
  const [bookingTab, setBookingTab] = React.useState<"ACTIVE" | "HISTORY">(
    "ACTIVE"
  );

  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  // Receptionist routine admission state (strictly doctor-admitted patients awaiting a bed)
  const [patientSearch, setPatientSearch] = React.useState("");
  const [patientId, setPatientId] = React.useState(
    isDoctor
      ? (initialData.patients[0]?.id ?? "")
      : (initialData.pendingAdmissions[0]?.patientId ?? "")
  );
  const [wardType, setWardType] = React.useState<string>(
    isDoctor ? "EMERGENCY" : "GENERAL"
  );
  const [bedId, setBedId] = React.useState<string>("");
  const [doctorId, setDoctorId] = React.useState<string>(
    (!isDoctor && initialData.pendingAdmissions[0]?.doctorId) ||
      initialData.doctors[0]?.id ||
      ""
  );
  const [admissionDate, setAdmissionDate] =
    React.useState<string>(getTodayDateString);
  const [expectedDischargeDate, setExpectedDischargeDate] =
    React.useState<string>(() => getDatePlusDays(3));
  const [reason, setReason] = React.useState(
    !isDoctor ? (initialData.pendingAdmissions[0]?.reason ?? "") : ""
  );
  const [notes, setNotes] = React.useState("");

  // Doctor emergency extra state
  const [patientMode, setPatientMode] = React.useState<"existing" | "new">(
    initialData.patients.length > 0 ? "existing" : "new"
  );
  const [newName, setNewName] = React.useState("");
  const [newPhone, setNewPhone] = React.useState("");
  const [newAge, setNewAge] = React.useState("");
  const [newGender, setNewGender] = React.useState<"Male" | "Female" | "Other">(
    "Male"
  );
  const [priority, setPriority] = React.useState<"CRITICAL" | "HIGH">(
    "CRITICAL"
  );

  // Action modal (Transfer / Discharge / Cancel)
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
    setData(next);
    if (typeof next.hasIcu === "boolean") {
      setIcuEnabled(next.hasIcu);
    }
  }, []);

  const { isSyncing, lastSyncedAt, syncNow } = useLiveSync({
    onSync: syncDashboard,
    intervalMs: 5000,
  });

  const filteredPatients = React.useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return data.patients;
    return data.patients.filter((p) =>
      [p.name, p.phone ?? "", p.email].join(" ").toLowerCase().includes(q)
    );
  }, [data.patients, patientSearch]);

  const filteredPendingAdmissions = React.useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return data.pendingAdmissions;
    return data.pendingAdmissions.filter((p) =>
      [p.name, p.phone ?? "", p.email, p.doctorName, p.reason ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [data.pendingAdmissions, patientSearch]);

  // Derived active patient selection for Receptionist: automatically clears once a bed is allotted
  const effectivePatientId = React.useMemo(() => {
    if (isDoctor) return patientId;
    if (data.pendingAdmissions.some((p) => p.patientId === patientId)) {
      return patientId;
    }
    return data.pendingAdmissions[0]?.patientId ?? "";
  }, [isDoctor, patientId, data.pendingAdmissions]);

  function handleSelectReceptionistPatient(nextPatientId: string): void {
    setPatientId(nextPatientId);
    const matched = data.pendingAdmissions.find(
      (p) => p.patientId === nextPatientId
    );
    if (matched) {
      if (matched.doctorId) setDoctorId(matched.doctorId);
      if (matched.reason) setReason(matched.reason);
    }
  }

  const visibleWardOptions = React.useMemo(
    () =>
      (isDoctor ? EMERGENCY_WARDS : ROUTINE_WARDS).filter(
        (w) => icuEnabled || w.value !== "ICU"
      ),
    [isDoctor, icuEnabled]
  );

  const visibleWardFilters = React.useMemo(
    () => ALL_WARD_FILTERS.filter((w) => icuEnabled || w.value !== "ICU"),
    [icuEnabled]
  );

  const effectiveWardType =
    !icuEnabled && wardType === "ICU"
      ? isDoctor
        ? "EMERGENCY"
        : "GENERAL"
      : wardType;

  const wardBeds = React.useMemo(
    () => data.beds.filter((b) => b.wardType === effectiveWardType),
    [data.beds, effectiveWardType]
  );

  const availableWardBeds = React.useMemo(
    () => wardBeds.filter((b) => b.status === "AVAILABLE"),
    [wardBeds]
  );

  // Derived active bed selection: clears automatically if bed becomes unavailable during live sync
  const effectiveBedId = React.useMemo(
    () => (availableWardBeds.some((b) => b.id === bedId) ? bedId : ""),
    [availableWardBeds, bedId]
  );

  const visibleBedsGrid = React.useMemo(() => {
    return data.beds.filter((b) => {
      if (wardFilter !== "ALL" && b.wardType !== wardFilter) return false;
      if (bedStatusFilter !== "ALL" && b.status !== bedStatusFilter) {
        return false;
      }
      return true;
    });
  }, [data.beds, wardFilter, bedStatusFilter]);

  const activeBookings = React.useMemo(
    () =>
      data.bookings.filter(
        (b) => b.status === "BOOKED" || b.status === "OCCUPIED"
      ),
    [data.bookings]
  );

  const historyBookings = React.useMemo(
    () =>
      data.bookings.filter(
        (b) => b.status !== "BOOKED" && b.status !== "OCCUPIED"
      ),
    [data.bookings]
  );

  const shownBookings =
    bookingTab === "ACTIVE" ? activeBookings : historyBookings;

  const transferTargets = React.useMemo(() => {
    if (!modalAction || modalAction.kind !== "TRANSFER") return [];
    return data.beds.filter(
      (b) =>
        b.status === "AVAILABLE" && b.id !== modalAction.booking.bed.id
    );
  }, [data.beds, modalAction]);

  function openActionModal(action: ModalAction): void {
    setActionError(null);
    setActionNotes("");
    if (action.kind === "TRANSFER") {
      const firstOpen = data.beds.find(
        (b) => b.status === "AVAILABLE" && b.id !== action.booking.bed.id
      );
      setTargetBedId(firstOpen?.id ?? "");
    }
    setModalAction(action);
  }

  async function handleSubmitBooking(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const endpoint = isDoctor
        ? "/api/doctor/emergency-beds"
        : "/api/receptionist/bed-bookings";

      const payload = isDoctor
        ? {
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
            wardType: effectiveWardType,
            bedId: effectiveBedId,
            priority,
            reason,
            notes,
          }
        : {
            patientId: effectivePatientId,
            wardType: effectiveWardType,
            bedId: effectiveBedId,
            doctorId,
            admissionDate,
            expectedDischargeDate,
            reason,
            notes,
          };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        booking?: BedBookingView;
        error?: string;
      };

      if (!res.ok || !json.booking) {
        setError(json.error ?? "Unable to book bed. Please check the form.");
        return;
      }

      setSuccessMsg(
        isDoctor
          ? `Emergency bed ${json.booking.bed.bedNumber} booked immediately (${json.booking.bookingNumber}) for ${json.booking.patient.name} · Priority: ${json.booking.priority}.`
          : `Bed ${json.booking.bed.bedNumber} allotted (${json.booking.bookingNumber}) to ${json.booking.patient.name} · Removed from pending doctor admissions.`
      );
      setBedId("");
      if (!isDoctor) {
        setPatientId("");
      }
      setReason("");
      setNotes("");
      if (isDoctor && patientMode === "new") {
        setNewName("");
        setNewPhone("");
        setNewAge("");
      }
      await syncDashboard();
      router.refresh();
    } catch {
      setError("Network error while booking bed. Please try again.");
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
          ? `Patient ${b.patient.name} transferred from ${b.transferredFromBedNumber ?? "previous bed"} to ${b.bed.bedNumber} (${b.bookingNumber}).`
          : modalAction.kind === "DISCHARGE"
            ? `Patient ${b.patient.name} discharged — Bed ${b.bed.bedNumber} is now AVAILABLE.`
            : `Booking ${b.bookingNumber} cancelled — Bed ${b.bed.bedNumber} is now AVAILABLE.`
      );
      setModalAction(null);
      await syncDashboard();
      router.refresh();
    } catch {
      setActionError("Network error while updating bed booking.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
            {isDoctor ? (
              <>
                <Siren className="size-3.5 text-[#E11D48]" />
                EMERGENCY &amp; ICU ADMISSION
              </>
            ) : (
              <>
                <BedDouble className="size-3.5 text-[#00685F]" />
                ROUTINE INPATIENT ADMISSION
              </>
            )}
          </div>
          <h1 className="editorial-heading mt-1.5">
            {isDoctor ? "Emergency Bed Booking" : "Bed Booking"}
          </h1>
          <p className="text-sm text-[#475569]">
            {hospitalName} ·{" "}
            {isDoctor
              ? "Book Emergency or ICU beds immediately and manage active transfers or discharges."
              : "Assign routine admission beds, monitor live occupancy, and transfer, discharge, or cancel bookings."}
          </p>
        </div>

        <LiveSyncBadge
          isSyncing={isSyncing}
          lastSyncedAt={lastSyncedAt}
          onSyncNow={syncNow}
          label="Live Bed Board"
        />
      </div>

      {/* Summary KPI Strip */}
      <section className="border-b border-slate-300/50 pb-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Total Beds
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#0F172A]">
              {data.summary.totalBeds}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Available
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#00685F]">
              {data.summary.availableBeds}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Occupied
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#B45309]">
              {data.summary.occupiedBeds}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Routine Active
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-sky-700">
              {data.summary.activeRoutineCount}
            </p>
          </div>
          <div className="glass-panel p-4">
            <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
              Emergency Active
            </p>
            <p className="mt-2 font-sans text-3xl leading-none font-extrabold tabular-nums text-[#E11D48]">
              {data.summary.activeEmergencyCount}
            </p>
          </div>
        </div>
      </section>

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

      {/* Booking Form Card */}
      <form
        onSubmit={handleSubmitBooking}
        className="glass-card space-y-5 p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3.5">
          <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
            {isDoctor
              ? "Immediate Emergency / ICU Bed Booking"
              : "New Routine Admission Booking"}
          </h2>

          {isDoctor && (
            <div className="flex items-center gap-1.5 rounded-full border border-white/80 bg-white/40 p-1">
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
                Quick Add Patient
              </button>
            </div>
          )}
        </div>

        {/* Patient Selection or Quick Add */}
        {isDoctor && patientMode === "new" ? (
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#00685F]/20 bg-[#E6F4F1]/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label
                htmlFor="eb-new-name"
                className="text-xs font-bold text-[#0F172A]"
              >
                Patient Full Name *
              </label>
              <input
                id="eb-new-name"
                required
                placeholder="e.g. Ramesh Kumar"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="glass-input h-10 w-full px-3 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="eb-new-phone"
                className="text-xs font-bold text-[#0F172A]"
              >
                Phone Number *
              </label>
              <input
                id="eb-new-phone"
                required
                placeholder="+91-9876543210"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="glass-input h-10 w-full px-3 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="eb-new-age"
                className="text-xs font-bold text-[#0F172A]"
              >
                Age (Years) *
              </label>
              <input
                id="eb-new-age"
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
                htmlFor="eb-new-gender"
                className="text-xs font-bold text-[#0F172A]"
              >
                Gender *
              </label>
              <select
                id="eb-new-gender"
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
        ) : isDoctor ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="bb-patient-search"
                className="text-xs font-bold text-[#0F172A]"
              >
                Filter Patient List
              </label>
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 z-10 size-3.5 text-[#475569]" />
                <input
                  id="bb-patient-search"
                  placeholder="Search by patient name or phone..."
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  className="glass-input h-10 w-full pr-3 pl-9 text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label
                htmlFor="bb-patient"
                className="text-xs font-bold text-[#0F172A]"
              >
                Patient *
              </label>
              <select
                id="bb-patient"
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
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#00685F]/25 bg-[#E6F4F1]/65 px-4 py-2.5 text-xs">
              <span className="font-bold text-[#003732]">
                Doctor-Admitted Patients Waiting for Bed Allotment
              </span>
              <span className="rounded-full bg-[#00685F] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                {data.pendingAdmissions.length} waiting
              </span>
            </div>

            {data.pendingAdmissions.length === 0 ? (
              <div className="rounded-2xl border border-amber-400/50 bg-amber-50/85 px-4 py-3 text-xs font-medium text-amber-950">
                No patients have been marked <strong>&ldquo;Admit the Patient&rdquo;</strong> by a doctor yet. As soon as a doctor recommends admission during consultation, the patient&apos;s name appears here automatically for bed allotment and is removed once a bed is assigned.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="bb-patient-search"
                    className="text-xs font-bold text-[#0F172A]"
                  >
                    Filter Doctor-Admitted Patients
                  </label>
                  <div className="relative flex items-center">
                    <Search className="pointer-events-none absolute left-3 z-10 size-3.5 text-[#475569]" />
                    <input
                      id="bb-patient-search"
                      placeholder="Search admitted patient name, phone, or doctor..."
                      value={patientSearch}
                      onChange={(e) => setPatientSearch(e.target.value)}
                      className="glass-input h-10 w-full pr-3 pl-9 text-xs"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="bb-patient"
                    className="text-xs font-bold text-[#0F172A]"
                  >
                    Doctor-Admitted Patient * ({filteredPendingAdmissions.length} ready)
                  </label>
                  <select
                    id="bb-patient"
                    required
                    value={effectivePatientId}
                    onChange={(e) =>
                      handleSelectReceptionistPatient(e.target.value)
                    }
                    className="glass-input h-10 w-full px-3 text-xs"
                  >
                    <option value="">Select a doctor-admitted patient...</option>
                    {filteredPendingAdmissions.map((p) => (
                      <option key={p.admissionRequestId} value={p.patientId}>
                        {p.name}
                        {p.phone ? ` · ${p.phone}` : ""} — Admitted by{" "}
                        {p.doctorName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Ward, Bed, Doctor / Priority */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label
              htmlFor="bb-ward"
              className="text-xs font-bold text-[#0F172A]"
            >
              Ward Type *
            </label>
            <select
              id="bb-ward"
              value={effectiveWardType}
              onChange={(e) => {
                setWardType(e.target.value);
                setBedId("");
              }}
              className="glass-input h-10 w-full px-3 text-xs"
            >
              {visibleWardOptions.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="bb-bed"
              className="text-xs font-bold text-[#0F172A]"
            >
              Available Bed Number * ({availableWardBeds.length}/{wardBeds.length} open)
            </label>
            <select
              id="bb-bed"
              required
              value={effectiveBedId}
              onChange={(e) => setBedId(e.target.value)}
              className="glass-input h-10 w-full px-3 font-mono text-xs"
            >
              <option value="">
                {availableWardBeds.length > 0
                  ? "Select available bed..."
                  : "No available beds in ward"}
              </option>
              {wardBeds.map((b) => (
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

          {isDoctor ? (
            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="eb-priority"
                className="text-xs font-bold text-[#0F172A]"
              >
                Emergency Priority *
              </label>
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
          ) : (
            <>
              <div className="space-y-1">
                <label
                  htmlFor="bb-doctor"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Attending Doctor *
                </label>
                <select
                  id="bb-doctor"
                  required
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                  className="glass-input h-10 w-full px-3 text-xs"
                >
                  <option value="">Select doctor...</option>
                  {data.doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.specialization})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label
                    htmlFor="bb-adm-date"
                    className="text-xs font-bold text-[#0F172A]"
                  >
                    Admission *
                  </label>
                  <input
                    id="bb-adm-date"
                    type="date"
                    required
                    value={admissionDate}
                    onChange={(e) => setAdmissionDate(e.target.value)}
                    className="glass-input h-10 w-full px-2 font-mono text-[11px]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="bb-dis-date"
                    className="text-xs font-bold text-[#0F172A]"
                  >
                    Exp. Discharge *
                  </label>
                  <input
                    id="bb-dis-date"
                    type="date"
                    required
                    min={admissionDate}
                    value={expectedDischargeDate}
                    onChange={(e) => setExpectedDischargeDate(e.target.value)}
                    className="glass-input h-10 w-full px-2 font-mono text-[11px]"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Reason & Notes */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="bb-reason"
              className="text-xs font-bold text-[#0F172A]"
            >
              {isDoctor ? "Emergency Reason *" : "Reason for Admission *"}
            </label>
            <input
              id="bb-reason"
              required
              placeholder={
                isDoctor
                  ? "e.g. Acute cardiac distress / trauma stabilization"
                  : "e.g. Post-surgery recovery & observation"
              }
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="glass-input h-10 w-full px-3 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label
              htmlFor="bb-notes"
              className="text-xs font-bold text-[#0F172A]"
            >
              Clinical / Desk Notes (optional)
            </label>
            <input
              id="bb-notes"
              placeholder="Oxygen requirement, isolation note, attendant info..."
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
              availableWardBeds.length === 0 ||
              !effectiveBedId ||
              (!isDoctor && !effectivePatientId)
            }
            className={`inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-bold text-white shadow-sm transition-all disabled:opacity-50 ${
              isDoctor
                ? "bg-[#E11D48] hover:bg-[#BE123C]"
                : "glass-btn-primary"
            }`}
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Booking Bed...
              </>
            ) : isDoctor ? (
              <>
                <Siren className="size-4" />
                Book Emergency Bed Immediately
              </>
            ) : (
              <>
                <BedDouble className="size-4" />
                Confirm Routine Bed Booking
              </>
            )}
          </button>
        </div>
      </form>

      {/* Active & History Bookings Table */}
      <section className="glass-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
          <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
            Bed Bookings ({activeBookings.length} Active)
          </h2>
          <div className="flex gap-1.5 rounded-full border border-white/80 bg-white/40 p-1">
            <button
              type="button"
              onClick={() => setBookingTab("ACTIVE")}
              className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                bookingTab === "ACTIVE"
                  ? "bg-white/90 text-[#0F172A] shadow-sm"
                  : "text-[#475569]"
              }`}
            >
              Active ({activeBookings.length})
            </button>
            <button
              type="button"
              onClick={() => setBookingTab("HISTORY")}
              className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                bookingTab === "HISTORY"
                  ? "bg-white/90 text-[#0F172A] shadow-sm"
                  : "text-[#475569]"
              }`}
            >
              History ({historyBookings.length})
            </button>
          </div>
        </div>

        {shownBookings.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#475569]">
            {bookingTab === "ACTIVE"
              ? "No active bed bookings yet."
              : "No transferred, discharged, or cancelled bookings yet."}
          </p>
        ) : (
          <div className="space-y-3">
            {shownBookings.map((b) => {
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
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          b.bookingType === "EMERGENCY"
                            ? "border-[#E11D48]/35 bg-[#FFE4E6]/85 text-[#881337]"
                            : "border-sky-400/40 bg-sky-50/85 text-sky-900"
                        }`}
                      >
                        {b.bookingType}
                        {b.priority ? ` · ${b.priority}` : ""}
                      </span>
                      <span className="rounded-full border border-[#00685F]/30 bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
                        {b.bed.bedNumber} · {b.bed.wardTypeLabel}
                      </span>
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
                      {b.expectedDischargeDate && (
                        <span>
                          <strong>Exp. Discharge:</strong>{" "}
                          {formatShortDate(b.expectedDischargeDate)}
                        </span>
                      )}
                      {b.actualDischargeDate && (
                        <span>
                          <strong>Discharged:</strong>{" "}
                          {formatShortDate(b.actualDischargeDate)}
                        </span>
                      )}
                      <span>
                        <strong>Booked by:</strong> {b.bookedByName} (
                        {b.bookedByRole})
                      </span>
                      {b.transferredFromBedNumber && (
                        <span>
                          <strong>From:</strong> {b.transferredFromBedNumber}
                        </span>
                      )}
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

      {/* Live Physical Bed Board (Available & Occupied) */}
      <section className="glass-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-3.5">
          <div>
            <h2 className="font-sans text-lg font-extrabold text-[#0F172A]">
              Live Bed Availability Board ({visibleBedsGrid.length} Beds)
            </h2>
            <p className="text-xs text-[#475569]">
              Green = Available · Amber = Occupied · Click an available bed to
              select it in the form above.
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

        <div className="flex flex-wrap gap-1.5">
          {visibleWardFilters.map((w) => (
            <button
              key={w.value}
              type="button"
              onClick={() => setWardFilter(w.value)}
              className={`px-3 py-1 text-xs ${
                wardFilter === w.value
                  ? "glass-pill-active"
                  : "glass-pill-idle"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
          {visibleBedsGrid.map((bed: PhysicalBedView) => {
            const isAvailable = bed.status === "AVAILABLE";
            const isSelected = effectiveBedId === bed.id;
            const canQuickPick =
              isAvailable &&
              (isDoctor
                ? bed.wardType === "EMERGENCY" || bed.wardType === "ICU"
                : bed.wardType !== "EMERGENCY");

            return (
              <button
                key={bed.id}
                type="button"
                disabled={!canQuickPick}
                onClick={() => {
                  setWardType(bed.wardType);
                  setBedId(bed.id);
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
                <span className="text-[10px] font-bold opacity-85">
                  {bed.wardTypeLabel}
                </span>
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
                    ? `Transfer Bed — ${modalAction.booking.bed.bedNumber}`
                    : modalAction.kind === "DISCHARGE"
                      ? `Discharge Patient — ${modalAction.booking.bed.bedNumber}`
                      : `Cancel Booking — ${modalAction.booking.bookingNumber}`}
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
                    htmlFor="transfer-target-bed"
                    className="text-xs font-bold text-[#0F172A]"
                  >
                    Select Target Available Bed *
                  </label>
                  <select
                    id="transfer-target-bed"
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
                  htmlFor="modal-action-notes"
                  className="text-xs font-bold text-[#0F172A]"
                >
                  Notes (optional)
                </label>
                <Textarea
                  id="modal-action-notes"
                  rows={2}
                  placeholder={
                    modalAction.kind === "TRANSFER"
                      ? "Reason for transfer..."
                      : modalAction.kind === "DISCHARGE"
                        ? "Discharge instructions or notes..."
                        : "Reason for cancellation..."
                  }
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  className="rounded-xl border-surface-border bg-white text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalAction(null)}
                  className="h-9 rounded-xl text-xs"
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  disabled={
                    actionBusy ||
                    (modalAction.kind === "TRANSFER" && !targetBedId)
                  }
                  className={`h-9 rounded-xl px-4 text-xs font-bold text-white ${
                    modalAction.kind === "CANCEL"
                      ? "bg-[#E11D48] hover:bg-[#BE123C]"
                      : "bg-[#00685F] hover:bg-[#00524B]"
                  }`}
                >
                  {actionBusy ? (
                    <Loader2 className="size-3.5 animate-spin" />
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
