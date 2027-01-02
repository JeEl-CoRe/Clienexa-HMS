"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  BedDouble,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Lock,
  Pill,
  Search,
  Stethoscope,
  X,
} from "lucide-react";
import { ActiveConsultationWorkspace } from "@/components/doctor/active-consultation-workspace";
import { AdmittedPatientsWorkspace } from "@/components/doctor/admitted-patients-workspace";
import { LiveSyncBadge } from "@/components/layout/live-sync-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import type { AdmittedPatientItem } from "@/lib/services/doctor-admitted";
import type { OtBookingView } from "@/lib/services/operation-theater";
import { formatWeightDisplay, hasAnyVitals } from "@/lib/vitals";
import type {
  DoctorAppointmentItem,
  DoctorQueueSummary,
} from "@/lib/services/doctor-appointments";

interface ConsultationQueueProps {
  initialAppointments: DoctorAppointmentItem[];
  initialSummary: DoctorQueueSummary;
  initialAdmittedPatients: AdmittedPatientItem[];
  initialOtBookings?: OtBookingView[];
  todayIsoDate: string;
  hasBedBooking?: boolean;
  hasIcu?: boolean;
  hasOt?: boolean;
}

type StatusTab = "CURRENT" | "ADMITTED" | "OT" | "COMPLETED";

const OT_STATUS_ORDER: Record<OtBookingView["status"], number> = {
  IN_SURGERY: 0,
  PRE_OP_READY: 1,
  SCHEDULED: 2,
  REQUESTED: 3,
  COMPLETED: 4,
  CANCELLED: 5,
};

function otStatusBadge(status: OtBookingView["status"]): {
  label: string;
  className: string;
} {
  switch (status) {
    case "IN_SURGERY":
      return {
        label: "In Surgery",
        className: "border-[#E11D48]/35 bg-[#FFE4E6] text-[#881337]",
      };
    case "PRE_OP_READY":
      return {
        label: "Pre-Op Ready",
        className: "border-[#1E7A56]/35 bg-[#E8F8F0] text-[#135D41]",
      };
    case "SCHEDULED":
      return {
        label: "Scheduled",
        className: "border-[#C7DAFA] bg-[#DFE9FC] text-[#1D4ED8]",
      };
    case "REQUESTED":
      return {
        label: "Requested",
        className: "border-amber-400/60 bg-amber-50 text-amber-900",
      };
    case "COMPLETED":
      return {
        label: "Completed",
        className: "border-[#00685F]/35 bg-[#E6F4F1] text-[#003732]",
      };
    case "CANCELLED":
      return {
        label: "Cancelled",
        className: "border-slate-300 bg-slate-100 text-slate-600",
      };
  }
}

export function ConsultationQueue({
  initialAppointments,
  initialSummary,
  initialAdmittedPatients,
  initialOtBookings = [],
  todayIsoDate,
  hasBedBooking = false,
  hasIcu = false,
  hasOt = false,
}: ConsultationQueueProps): React.JSX.Element {
  const router = useRouter();
  const canViewAdmitted = hasBedBooking || hasIcu;
  const [appointments, setAppointments] =
    React.useState<DoctorAppointmentItem[]>(initialAppointments);
  const [summary, setSummary] =
    React.useState<DoctorQueueSummary>(initialSummary);
  const [admittedPatients, setAdmittedPatients] = React.useState<
    AdmittedPatientItem[]
  >(initialAdmittedPatients);
  const [otBookings, setOtBookings] =
    React.useState<OtBookingView[]>(initialOtBookings);
  const [tab, setTab] = React.useState<StatusTab>("CURRENT");
  const [completedQuery, setCompletedQuery] = React.useState("");
  const [otQuery, setOtQuery] = React.useState("");
  const [feedback, setFeedback] = React.useState<string | null>(null);

  // Doctor Complete Surgery modal state
  const [completingOt, setCompletingOt] = React.useState<OtBookingView | null>(
    null
  );
  const [otOperativeNotes, setOtOperativeNotes] = React.useState("");
  const [otSurgeonFee, setOtSurgeonFee] = React.useState("");
  const [otAnesthetistFee, setOtAnesthetistFee] = React.useState("");
  const [otSubmitting, setOtSubmitting] = React.useState(false);
  const [otModalError, setOtModalError] = React.useState<string | null>(null);

  const syncQueue = React.useCallback(async (): Promise<void> => {
    const [apptRes, admittedRes, otRes] = await Promise.all([
      fetch("/api/doctor/appointments", { cache: "no-store" }),
      canViewAdmitted
        ? fetch("/api/doctor/admitted-patients", { cache: "no-store" })
        : Promise.resolve(null),
      hasOt
        ? fetch("/api/doctor/ot", { cache: "no-store" })
        : Promise.resolve(null),
    ]);
    if (apptRes.ok) {
      const data = (await apptRes.json()) as {
        appointments?: DoctorAppointmentItem[];
        summary?: DoctorQueueSummary;
      };
      if (data.appointments) setAppointments(data.appointments);
      if (data.summary) setSummary(data.summary);
    }
    if (admittedRes?.ok) {
      const data = (await admittedRes.json()) as {
        admittedPatients?: AdmittedPatientItem[];
      };
      if (data.admittedPatients) setAdmittedPatients(data.admittedPatients);
    }
    if (otRes?.ok) {
      const data = (await otRes.json()) as {
        bookings?: OtBookingView[];
      };
      if (data.bookings) setOtBookings(data.bookings);
    }
  }, [canViewAdmitted, hasOt]);

  const { isSyncing, lastSyncedAt, syncNow } = useLiveSync({
    onSync: syncQueue,
    intervalMs: 5000,
  });

  // Backend strictly returns at most ONE ACCEPTED appointment (#1 FIFO current patient)
  const currentPatient =
    appointments.find((item) => item.status === "ACCEPTED") ?? null;
  const completedList = appointments.filter(
    (item) => item.status === "COMPLETED"
  );
  const filteredCompleted = completedList.filter((appt) => {
    const q = completedQuery.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      appt.appointmentNumber,
      appt.patient.name,
      appt.patient.phone ?? "",
      appt.patient.email,
      appt.reason ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  const sortedFilteredOt = React.useMemo(() => {
    const q = otQuery.trim().toLowerCase();
    return [...otBookings]
      .filter((b) => {
        if (!q) return true;
        const haystack = [
          b.otNumber,
          b.procedureName,
          b.patient.name,
          b.patient.phone ?? "",
          b.otRoom?.roomNumber ?? "",
          b.otRoom?.name ?? "",
          b.status,
          b.urgency,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const rankDiff = OT_STATUS_ORDER[a.status] - OT_STATUS_ORDER[b.status];
        if (rankDiff !== 0) return rankDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [otBookings, otQuery]);

  async function handleConsultationCompleted(message: string): Promise<void> {
    setFeedback(message);
    await syncQueue();
    router.refresh();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openCompleteOtModal(booking: OtBookingView): void {
    setCompletingOt(booking);
    setOtOperativeNotes(booking.operativeNotes ?? "");
    setOtSurgeonFee(String(booking.surgeonFee ?? 0));
    setOtAnesthetistFee(String(booking.anesthetistFee ?? 0));
    setOtModalError(null);
  }

  async function handleCompleteOtSubmit(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!completingOt) return;
    setOtModalError(null);
    setOtSubmitting(true);
    try {
      const res = await fetch(`/api/doctor/ot/${completingOt.id}/complete`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operativeNotes: otOperativeNotes.trim(),
          surgeonFee: Math.max(0, Number(otSurgeonFee) || 0),
          anesthetistFee: Math.max(0, Number(otAnesthetistFee) || 0),
        }),
      });
      const data = (await res.json()) as {
        booking?: OtBookingView;
        error?: string;
      };
      if (!res.ok || !data.booking) {
        setOtModalError(data.error ?? "Unable to complete surgery.");
        return;
      }
      const completedNum = data.booking.otNumber;
      const patientName = completingOt.patient.name;
      setCompletingOt(null);
      setFeedback(
        `Surgery ${completedNum} for ${patientName} marked COMPLETED. OT room entered automatic sterilization, post-op transfer triggered (if reserved), and OT charges synced to Billing.`
      );
      await syncQueue();
      router.refresh();
    } catch {
      setOtModalError("Network error while completing surgery.");
    } finally {
      setOtSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <LiveSyncBadge
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncNow={syncNow}
      />

      {/* Cardless Floating Tabs Header with Bottom Divider Line */}
      <div className="space-y-4">
        {tab === "COMPLETED" && (
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-4 z-10 size-5 text-[#475569]" />
            <input
              type="search"
              placeholder="Search completed patient name, phone, token, or reason..."
              value={completedQuery}
              onChange={(e) => setCompletedQuery(e.target.value)}
              className="h-12 w-full rounded-full border border-white/95 bg-white/85 pr-10 pl-12 text-sm font-medium text-[#0F172A] shadow-md shadow-[#00685F]/8 backdrop-blur-xl placeholder:text-[#64748B] transition-all focus:border-[#00685F]/60 focus:bg-white focus:ring-2 focus:ring-[#00685F]/20 focus:outline-none sm:h-[52px] sm:text-base"
            />
            {completedQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setCompletedQuery("")}
                className="absolute right-3.5 z-10 flex size-6 items-center justify-center rounded-full bg-slate-200/80 text-[#475569] transition-colors hover:bg-slate-300/80 hover:text-[#0F172A]"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="border-b border-slate-300/50">
          <div className="flex items-end justify-between gap-4">
            <div
              role="tablist"
              aria-label="Consultation views"
              className="no-scrollbar flex items-center gap-7 overflow-x-auto pt-1 sm:gap-10"
            >
              {(
                [
                  {
                    id: "CURRENT" as const,
                    label: "Current Patient",
                    count: currentPatient ? 1 : 0,
                    icon: Stethoscope,
                  },
                  ...(canViewAdmitted
                    ? [
                        {
                          id: "ADMITTED" as const,
                          label: "Admitted Patients",
                          count: admittedPatients.length,
                          icon: BedDouble,
                        },
                      ]
                    : []),
                  ...(hasOt
                    ? [
                        {
                          id: "OT" as const,
                          label: "OT Cases",
                          count: otBookings.length,
                          icon: Activity,
                        },
                      ]
                    : []),
                  {
                    id: "COMPLETED" as const,
                    label: "Completed",
                    count: completedList.length,
                    icon: ClipboardCheck,
                  },
                ]
              ).map((tabItem) => {
                const Icon = tabItem.icon;
                const isActive = tab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setTab(tabItem.id)}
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
                    <span className="flex items-center gap-1 text-xs whitespace-nowrap">
                      <span
                        className={
                          isActive
                            ? "font-extrabold text-[#0F172A]"
                            : "font-medium text-[#475569]"
                        }
                      >
                        {tabItem.label}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          isActive
                            ? "bg-[#00685F]/15 text-[#003732]"
                            : "bg-white/65 text-[#64748B]"
                        }`}
                      >
                        {tabItem.count}
                      </span>
                    </span>
                    {isActive && (
                      <span className="absolute right-0 bottom-0 left-0 h-[3px] rounded-full bg-[#00685F]" />
                    )}
                  </button>
                );
              })}
            </div>

            {summary.waitingAfterCurrentCount > 0 && (
              <span className="mb-3 hidden shrink-0 items-center gap-1.5 rounded-full border border-[#00685F]/25 bg-[#E6F4F1]/85 px-3 py-1 font-mono text-xs font-bold text-[#003732] sm:inline-flex">
                <Lock className="size-3 text-[#00685F]" />
                {summary.waitingAfterCurrentCount} waiting outside
              </span>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/90 px-4 py-3 text-xs font-bold text-[#003732] sm:text-sm">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Main Content */}
      {tab === "CURRENT" ? (
        currentPatient ? (
          <div className="space-y-4">
            <ActiveConsultationWorkspace
              key={currentPatient.id}
              appointment={currentPatient}
              todayIsoDate={todayIsoDate}
              waitingAfterCurrentCount={summary.waitingAfterCurrentCount}
              hasBedBooking={hasBedBooking}
              hasOt={hasOt}
              onOtRequested={async (message) => {
                setFeedback(message);
                await syncQueue();
                router.refresh();
              }}
              onCompleted={handleConsultationCompleted}
            />

            {/* Privacy-preserving waiting queue counter (NO next-patient PII shown!) */}
            <div className="glass-inset flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs text-[#475569]">
              <div className="flex items-center gap-2 font-bold text-[#0F172A]">
                <Lock className="size-3.5 text-[#00685F]" />
                {summary.waitingAfterCurrentCount > 0 ? (
                  <span>
                    {summary.waitingAfterCurrentCount} more patient(s) waiting
                    in the reception area
                  </span>
                ) : (
                  <span>No other patients waiting after this consultation</span>
                )}
              </div>
              {summary.waitingAfterCurrentCount > 0 && (
                <span>
                  Click <strong>Mark as Complete &amp; Call Next</strong> above
                  to advance the queue and reveal the next patient.
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="glass-card flex flex-col items-center gap-2.5 px-6 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full border border-white/80 bg-white/50 text-[#475569]">
              <ClipboardCheck className="size-5" />
            </div>
            <p className="text-base font-bold text-[#0F172A]">
              No Active Patient Right Now
            </p>
            <p className="max-w-md text-sm text-[#475569]">
              As soon as the Receptionist accepts an appointment or registers a
              walk-in patient for you, the first patient in line appears here
              automatically with their report and prescription workspace ready.
            </p>
          </div>
        )
      ) : tab === "ADMITTED" && canViewAdmitted ? (
        <AdmittedPatientsWorkspace
          admittedPatients={admittedPatients}
          hasIcu={hasIcu}
          hasOt={hasOt}
          onPrescriptionIssued={async (message) => {
            setFeedback(message);
            await syncQueue();
            router.refresh();
          }}
        />
      ) : tab === "OT" && hasOt ? (
        <div className="space-y-4">
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-4 z-10 size-5 text-[#475569]" />
            <input
              type="search"
              placeholder="Search OT number, procedure, patient name, phone, room, or status..."
              value={otQuery}
              onChange={(e) => setOtQuery(e.target.value)}
              className="h-12 w-full rounded-full border border-white/95 bg-white/85 pr-10 pl-12 text-sm font-medium text-[#0F172A] shadow-md shadow-[#00685F]/8 backdrop-blur-xl placeholder:text-[#64748B] transition-all focus:border-[#00685F]/60 focus:bg-white focus:ring-2 focus:ring-[#00685F]/20 focus:outline-none sm:h-[52px] sm:text-base"
            />
            {otQuery && (
              <button
                type="button"
                aria-label="Clear OT search"
                onClick={() => setOtQuery("")}
                className="absolute right-3.5 z-10 flex size-6 items-center justify-center rounded-full bg-slate-200/80 text-[#475569] transition-colors hover:bg-slate-300/80 hover:text-[#0F172A]"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {sortedFilteredOt.length === 0 ? (
            <div className="glass-card flex flex-col items-center gap-2.5 px-6 py-16 text-center">
              <div className="flex size-12 items-center justify-center rounded-full border border-white/80 bg-white/50 text-[#475569]">
                <Activity className="size-5" />
              </div>
              <p className="text-base font-bold text-[#0F172A]">
                {otQuery.trim()
                  ? "No Matching Surgery Cases"
                  : "No Operation Theater Cases Yet"}
              </p>
              <p className="max-w-md text-sm text-[#475569]">
                {otQuery.trim()
                  ? "Try clearing or adjusting your search query."
                  : "Click \"Schedule Surgery (OT)\" from Current Patient or Admitted Patients to order an Operation Theater slot."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-300/50">
              {sortedFilteredOt.map((item) => {
                const badge = otStatusBadge(item.status);
                const initial =
                  item.patient.name.trim().charAt(0).toUpperCase() || "P";
                return (
                  <article key={item.id} className="space-y-3 py-5 first:pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#ECC754] font-sans text-lg font-extrabold text-white shadow-sm">
                          {initial}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#334155] uppercase">
                              ({item.otNumber})
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            {item.urgency === "EMERGENCY" && (
                              <span className="rounded-full border border-[#E11D48]/35 bg-[#FFE4E6] px-2.5 py-0.5 text-[11px] font-extrabold text-[#881337] uppercase">
                                Emergency OT
                              </span>
                            )}
                            {item.otRoom && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#003732] uppercase">
                                <Building2 className="size-3 text-[#00685F]" />
                                {item.otRoom.roomNumber} · {item.otRoom.name}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <Link
                              href={`/doctor/patients/${item.patient.id}`}
                              className="truncate font-sans text-xl font-extrabold tracking-tight text-[#1E293B] uppercase transition-colors hover:text-[#00685F]"
                            >
                              {item.patient.name}
                            </Link>
                            <span className="text-sm font-bold text-[#00685F]">
                              — {item.procedureName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.status === "IN_SURGERY" && (
                          <button
                            type="button"
                            onClick={() => openCompleteOtModal(item)}
                            className="glass-btn-solid h-9 px-4 text-xs"
                          >
                            <CheckCircle2 className="size-3.5" />
                            Complete Surgery
                          </button>
                        )}
                        <Link
                          href={`/doctor/patients/${item.patient.id}`}
                          className="inline-flex shrink-0 items-center justify-center rounded-full border border-[#C7DAFA] bg-[#DFE9FC] px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] transition-colors hover:bg-[#D0E0FC]"
                        >
                          Patient History
                        </Link>
                      </div>
                    </div>

                    {/* OT Schedule, Pre-Op Readiness & Post-Op Bed Strip */}
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#A7DFC6] bg-[#E8F8F0]/90 px-4 py-2.5 text-xs">
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-bold text-[#475569] uppercase">
                          PHONE:
                        </span>
                        <span className="font-mono font-bold text-[#135D41]">
                          {item.patient.phone || "Not provided"}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1.5">
                        <span className="font-bold text-[#475569] uppercase">
                          DURATION:
                        </span>
                        <span className="font-mono font-bold text-[#135D41]">
                          {item.estimatedMinutes} min
                        </span>
                      </div>
                      {item.scheduledStart && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-[#475569] uppercase">
                            SCHEDULED:
                          </span>
                          <span className="font-mono font-bold text-[#135D41]">
                            {new Date(item.scheduledStart).toLocaleString(
                              "en-IN",
                              { dateStyle: "medium", timeStyle: "short" }
                            )}
                          </span>
                        </div>
                      )}
                      {item.actualStartAt && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-[#475569] uppercase">
                            STARTED:
                          </span>
                          <span className="font-mono font-bold text-[#135D41]">
                            {new Date(item.actualStartAt).toLocaleTimeString(
                              "en-IN",
                              { timeStyle: "medium" }
                            )}
                          </span>
                        </div>
                      )}
                      {item.actualEndAt && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-[#475569] uppercase">
                            ENDED:
                          </span>
                          <span className="font-mono font-bold text-[#135D41]">
                            {new Date(item.actualEndAt).toLocaleTimeString(
                              "en-IN",
                              { timeStyle: "medium" }
                            )}
                          </span>
                        </div>
                      )}
                      {item.postOpBed && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-bold text-[#475569] uppercase">
                            POST-OP BED:
                          </span>
                          <span className="rounded-md border border-[#1E7A56]/60 bg-white/90 px-2 py-0.5 font-mono font-bold text-[#135D41]">
                            {item.postOpBed.bedNumber} ({item.postOpBed.wardLabel})
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Pre-Op Checklist Badges & Operative / Pre-Op Notes */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${
                          item.preOpVitalsChecked
                            ? "border-[#1E7A56]/35 bg-[#E8F8F0] text-[#135D41]"
                            : "border-slate-300 bg-white/80 text-[#64748B]"
                        }`}
                      >
                        {item.preOpVitalsChecked ? "✓" : "○"} Vitals
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${
                          item.preOpConsentSigned
                            ? "border-[#1E7A56]/35 bg-[#E8F8F0] text-[#135D41]"
                            : "border-slate-300 bg-white/80 text-[#64748B]"
                        }`}
                      >
                        {item.preOpConsentSigned ? "✓" : "○"} Consent
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${
                          item.preOpMedsReady
                            ? "border-[#1E7A56]/35 bg-[#E8F8F0] text-[#135D41]"
                            : "border-slate-300 bg-white/80 text-[#64748B]"
                        }`}
                      >
                        {item.preOpMedsReady ? "✓" : "○"} Pre-Op Meds
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 ${
                          item.pharmacyPreOpStatus === "DISPENSED"
                            ? "border-[#1E7A56]/35 bg-[#E8F8F0] text-[#135D41]"
                            : item.pharmacyPreOpStatus === "PENDING"
                              ? "border-amber-400/60 bg-amber-50 text-amber-900"
                              : "border-slate-300 bg-white/80 text-[#64748B]"
                        }`}
                      >
                        Pharmacy:{" "}
                        {item.pharmacyPreOpStatus === "DISPENSED"
                          ? "Dispensed"
                          : item.pharmacyPreOpStatus === "PENDING"
                            ? "Pending"
                            : "No Order"}
                      </span>
                      {item.anesthetistName && (
                        <span className="rounded-full border border-slate-300 bg-white/80 px-2.5 py-0.5 text-[#334155]">
                          Anesthetist: {item.anesthetistName}
                        </span>
                      )}
                    </div>

                    {(item.preOpNotes || item.operativeNotes) && (
                      <div className="space-y-1 rounded-xl border border-[#F3B8C8] bg-[#FCEBF0]/90 px-4 py-2.5 text-xs">
                        {item.preOpNotes && (
                          <p className="text-[#1E293B]">
                            <span className="font-extrabold tracking-wider text-[#334155] uppercase">
                              PRE-OP NOTES:{" "}
                            </span>
                            <span className="font-semibold">
                              {item.preOpNotes}
                            </span>
                          </p>
                        )}
                        {item.operativeNotes && (
                          <p className="text-[#1E293B]">
                            <span className="font-extrabold tracking-wider text-[#334155] uppercase">
                              OPERATIVE NOTES:{" "}
                            </span>
                            <span className="font-semibold">
                              {item.operativeNotes}
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : filteredCompleted.length === 0 ? (
        <div className="glass-card flex flex-col items-center gap-2.5 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full border border-white/80 bg-white/50 text-[#475569]">
            <Clock className="size-5" />
          </div>
          <p className="text-base font-bold text-[#0F172A]">
            {completedQuery.trim()
              ? "No Matching Completed Consultations"
              : "No Completed Consultations Yet"}
          </p>
          <p className="max-w-md text-sm text-[#475569]">
            {completedQuery.trim()
              ? "Try clearing or adjusting your search query."
              : "Consultations you mark completed appear here automatically."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-300/50">
          {filteredCompleted.map((appt) => {
            const scheduledDateObj = new Date(appt.scheduledAt);
            const formattedDateOnly = scheduledDateObj.toLocaleDateString(
              "en-IN",
              { dateStyle: "medium" }
            );
            const formattedTimeOnly = scheduledDateObj.toLocaleTimeString(
              "en-IN",
              { timeStyle: "short" }
            );
            const isWalkInEmail = appt.patient.email.endsWith(
              "@walkin.mediweb.local"
            );
            const isWalkIn =
              appt.appointmentNumber.startsWith("WLK-") || isWalkInEmail;
            const initial =
              appt.patient.name.trim().charAt(0).toUpperCase() || "P";

            return (
              <article
                key={appt.id}
                className="space-y-3 py-5 first:pt-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#ECC754] font-sans text-lg font-extrabold text-white shadow-sm">
                      {initial}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-slate-300/90 bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#334155] uppercase">
                          ({appt.appointmentNumber})
                        </span>
                        {(appt.patient.gender || appt.patient.age !== null) && (
                          <span className="rounded-full border border-slate-300/90 bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#334155] uppercase">
                            {[
                              appt.patient.gender,
                              appt.patient.age !== null
                                ? `(${appt.patient.age}Y)`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                        <span className="rounded-full border border-[#1E7A56]/35 bg-[#E8F8F0]/90 px-2.5 py-0.5 text-[11px] font-bold text-[#135D41] uppercase">
                          Completed
                        </span>
                        <span className="rounded-full border border-slate-300/90 bg-white/80 px-2.5 py-0.5 text-[11px] font-bold text-[#334155] uppercase">
                          {isWalkIn ? "Walk-In" : "App"}
                        </span>
                        {appt.prescriptionsCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#C7DAFA] bg-[#DFE9FC] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1D4ED8]">
                            <Pill className="size-3" />
                            {appt.prescriptionsCount} Rx
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/doctor/patients/${appt.patient.id}`}
                        className="block truncate font-sans text-xl font-extrabold tracking-tight text-[#1E293B] uppercase transition-colors hover:text-[#00685F]"
                      >
                        {appt.patient.name}
                      </Link>
                    </div>
                  </div>

                  <Link
                    href={`/doctor/patients/${appt.patient.id}`}
                    className="inline-flex shrink-0 items-center justify-center rounded-full border border-[#C7DAFA] bg-[#DFE9FC] px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] transition-colors hover:bg-[#D0E0FC]"
                  >
                    Patient History
                  </Link>
                </div>

                {/* Soft Mint-Green Vital Signs & Patient Info Strip */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[#A7DFC6] bg-[#E8F8F0]/90 px-4 py-2.5">
                  {hasAnyVitals(appt.vitals) ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold tracking-wider text-[#1E293B] uppercase">
                        <Activity className="size-3.5 text-[#1E7A56]" />
                        VITAL SIGNS:
                      </span>
                      {appt.vitals.bp && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#475569] uppercase">
                            BP
                          </span>
                          <span className="rounded-md border border-[#1E7A56]/60 bg-white/85 px-2 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                            {appt.vitals.bp} MMHG
                          </span>
                        </div>
                      )}
                      {appt.vitals.pulse !== null && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#475569] uppercase">
                            PULSE
                          </span>
                          <span className="rounded-md border border-[#1E7A56]/60 bg-white/85 px-2 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                            {appt.vitals.pulse} BPM
                          </span>
                        </div>
                      )}
                      {appt.vitals.weightKg !== null && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#475569] uppercase">
                            WEIGHT
                          </span>
                          <span className="rounded-md border border-[#1E7A56]/60 bg-white/85 px-2 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                            {formatWeightDisplay(appt.vitals.weightKg)}
                          </span>
                        </div>
                      )}
                      {appt.vitals.sugar !== null && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#475569] uppercase">
                            SUGAR
                          </span>
                          <span className="rounded-md border border-[#1E7A56]/60 bg-white/85 px-2 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                            {appt.vitals.sugar} mg/dL
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="text-[11px] font-extrabold tracking-wider text-[#1E293B] uppercase">
                      PATIENT INFO:
                    </span>
                  )}
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[#475569] uppercase">
                      PHONE
                    </span>
                    <span className="rounded-md border border-[#1E7A56]/60 bg-white/85 px-2 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                      {appt.patient.phone || "Not provided"}
                    </span>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[#475569] uppercase">
                      DATE
                    </span>
                    <span className="rounded-md border border-[#1E7A56]/60 bg-white/85 px-2 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                      {formattedDateOnly} · {formattedTimeOnly}
                    </span>
                  </div>
                </div>

                {/* Soft Blush-Pink Reason Strip */}
                {appt.reason && (
                  <div className="flex flex-wrap items-baseline gap-2 rounded-xl border border-[#F3B8C8] bg-[#FCEBF0]/90 px-4 py-2.5">
                    <span className="text-[11px] font-extrabold tracking-wider text-[#334155] uppercase">
                      COMPLAINTS / REASON FOR VISIT:
                    </span>
                    <span className="text-sm font-bold text-[#1E293B]">
                      {appt.reason}
                    </span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Doctor Complete Surgery Modal */}
      {hasOt && (
        <Dialog
          open={Boolean(completingOt)}
          onOpenChange={(open) => {
            if (!open) setCompletingOt(null);
          }}
        >
          <DialogContent className="max-w-lg rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl backdrop-blur-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-heading text-xl font-bold text-[#0F172A]">
                <CheckCircle2 className="size-5 text-[#00685F]" />
                Complete Surgery ({completingOt?.otNumber})
              </DialogTitle>
              <DialogDescription className="text-xs text-[#475569]">
                Confirming completion locks exact surgery end time, puts{" "}
                <strong>{completingOt?.otRoom?.roomNumber ?? "OT Room"}</strong>{" "}
                into automatic sterilization turnaround, transfers{" "}
                <strong>{completingOt?.patient.name}</strong> to their reserved
                post-op bed (if any), and syncs OT charges to Billing.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={handleCompleteOtSubmit}
              className="mt-2 space-y-3.5 text-xs"
            >
              {otModalError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3 py-2 font-bold text-[#881337]">
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
                  <span>{otModalError}</span>
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Operative Summary / Post-Op Notes
                </label>
                <Textarea
                  rows={4}
                  placeholder="Procedure outcome, findings, estimated blood loss, post-op monitoring orders..."
                  value={otOperativeNotes}
                  onChange={(e) => setOtOperativeNotes(e.target.value)}
                  className="rounded-xl border-slate-300 bg-white/90 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-[#334155]">
                    Final Surgeon Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000000}
                    value={otSurgeonFee}
                    onChange={(e) => setOtSurgeonFee(e.target.value)}
                    className="glass-input h-9 w-full px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-[#334155]">
                    Final Anesthetist Fee (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5000000}
                    value={otAnesthetistFee}
                    onChange={(e) => setOtAnesthetistFee(e.target.value)}
                    className="glass-input h-9 w-full px-3 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompletingOt(null)}
                  className="glass-btn-secondary h-10 px-4 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={otSubmitting}
                  className="glass-btn-solid h-10 px-5 text-xs"
                >
                  {otSubmitting ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Completing Surgery...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-3.5" />
                      Confirm Surgery Completed
                    </>
                  )}
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
