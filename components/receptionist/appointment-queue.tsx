"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  BedDouble,
  BellRing,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileText,
  Info,
  Loader2,
  Phone,
  Search,
  Sparkles,
  Stethoscope,
  UserPlus,
  X,
  XCircle,
} from "lucide-react";
import { LiveSyncBadge } from "@/components/layout/live-sync-badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import { compareAcceptedQueueOrder } from "@/lib/queue-order";
import { formatWeightDisplay, hasAnyVitals } from "@/lib/vitals";
import type {
  HospitalDoctorOption,
  ReceptionistAppointmentItem,
  SaveVitalsResult,
  StatusUpdateResult,
} from "@/lib/services/receptionist-appointments";

interface AppointmentQueueProps {
  initialAppointments: ReceptionistAppointmentItem[];
  initialDoctors: HospitalDoctorOption[];
  initialAvailableBeds: number;
  receptionistName?: string;
}

type StatusFilter = "ALL" | "PENDING" | "ACCEPTED" | "COMPLETED" | "CLOSED";
type TypeFilter = "ALL" | "DOCTOR" | "BED";

interface DoctorWaitingRoomGroup {
  doctorId: string;
  doctorName: string;
  specialization: string;
  current: ReceptionistAppointmentItem;
  upNext: ReceptionistAppointmentItem | null;
  totalInQueue: number;
}

interface NextCallNotification {
  appointmentId: string;
  doctorName: string;
  patientName: string;
  appointmentNumber: string;
  phone: string | null;
}

/**
 * Matches the Doctor & Patient portals' exact strict FIFO order:
 * calendar day -> queue admission time (handledAt ?? createdAt) -> createdAt -> id.
 */
function compareFifo(
  a: ReceptionistAppointmentItem,
  b: ReceptionistAppointmentItem
): number {
  return compareAcceptedQueueOrder(a, b);
}

function buildDoctorQueues(items: ReceptionistAppointmentItem[]): {
  groups: DoctorWaitingRoomGroup[];
  positionByApptId: Map<string, number>;
} {
  const byDoctor = new Map<string, ReceptionistAppointmentItem[]>();
  for (const appt of items) {
    if (appt.type !== "DOCTOR" || appt.status !== "ACCEPTED" || !appt.doctor) {
      continue;
    }
    const list = byDoctor.get(appt.doctor.id) ?? [];
    list.push(appt);
    byDoctor.set(appt.doctor.id, list);
  }

  const groups: DoctorWaitingRoomGroup[] = [];
  const positionByApptId = new Map<string, number>();

  for (const [doctorId, list] of byDoctor.entries()) {
    list.sort(compareFifo);
    list.forEach((appt, idx) => {
      positionByApptId.set(appt.id, idx + 1);
    });
    const first = list[0];
    if (first && first.doctor) {
      groups.push({
        doctorId,
        doctorName: first.doctor.name,
        specialization: first.doctor.specialization,
        current: first,
        upNext: list[1] ?? null,
        totalInQueue: list.length,
      });
    }
  }

  groups.sort((a, b) => a.doctorName.localeCompare(b.doctorName));
  return { groups, positionByApptId };
}

export function AppointmentQueue({
  initialAppointments,
  initialDoctors,
  initialAvailableBeds,
  receptionistName,
}: AppointmentQueueProps): React.JSX.Element {
  void receptionistName;
  const router = useRouter();
  const [appointments, setAppointments] =
    React.useState<ReceptionistAppointmentItem[]>(initialAppointments);
  const [doctors, setDoctors] =
    React.useState<HospitalDoctorOption[]>(initialDoctors);
  const [availableBeds, setAvailableBeds] =
    React.useState<number>(initialAvailableBeds);
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("ALL");
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>("ALL");
  const [queueQuery, setQueueQuery] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [recentWalkInId, setRecentWalkInId] = React.useState<string | null>(
    null
  );
  const [callAlerts, setCallAlerts] = React.useState<NextCallNotification[]>(
    []
  );

  // Track previous #1 current patient per doctor to alert receptionist immediately when a doctor finishes
  const prevCurrentByDoctorRef = React.useRef<Map<string, string>>(
    new Map(
      buildDoctorQueues(initialAppointments).groups.map((g) => [
        g.doctorId,
        g.current.id,
      ])
    )
  );

  // Optional Vital Signs Modal State
  const [vitalsTarget, setVitalsTarget] =
    React.useState<ReceptionistAppointmentItem | null>(null);
  const [vitalBp, setVitalBp] = React.useState("");
  const [vitalPulse, setVitalPulse] = React.useState("");
  const [vitalWeight, setVitalWeight] = React.useState("");
  const [vitalSugar, setVitalSugar] = React.useState("");
  const [vitalsSubmitting, setVitalsSubmitting] = React.useState(false);
  const [vitalsError, setVitalsError] = React.useState<string | null>(null);

  // Optional Visiting Reason Modal State
  const [reasonTarget, setReasonTarget] =
    React.useState<ReceptionistAppointmentItem | null>(null);
  const [reasonDraft, setReasonDraft] = React.useState("");
  const [reasonSubmitting, setReasonSubmitting] = React.useState(false);
  const [reasonError, setReasonError] = React.useState<string | null>(null);

  const openVitalsDialog = React.useCallback(
    (appointment: ReceptionistAppointmentItem): void => {
      setVitalsError(null);
      // Pre-fill only if vitals were already recorded for THIS visit; otherwise start clean
      if (appointment.vitals.recordedForThisVisit) {
        setVitalBp(appointment.vitals.bp ?? "");
        setVitalPulse(
          appointment.vitals.pulse !== null
            ? String(appointment.vitals.pulse)
            : ""
        );
        setVitalWeight(
          appointment.vitals.weightKg !== null
            ? String(appointment.vitals.weightKg)
            : ""
        );
        setVitalSugar(
          appointment.vitals.sugar !== null
            ? String(appointment.vitals.sugar)
            : ""
        );
      } else {
        setVitalBp("");
        setVitalPulse("");
        setVitalWeight("");
        setVitalSugar("");
      }
      setVitalsTarget(appointment);
    },
    []
  );

  const openReasonDialog = React.useCallback(
    (appointment: ReceptionistAppointmentItem): void => {
      setReasonError(null);
      setReasonDraft(appointment.reason ?? "");
      setReasonTarget(appointment);
    },
    []
  );

  // Walk-In Manual Appointment Modal State
  const [walkInOpen, setWalkInOpen] = React.useState(false);
  const [walkInName, setWalkInName] = React.useState("");
  const [walkInPhone, setWalkInPhone] = React.useState("");
  const [walkInAge, setWalkInAge] = React.useState("");
  const [walkInGender, setWalkInGender] = React.useState("");
  const [walkInDoctorId, setWalkInDoctorId] = React.useState("");
  const [walkInTimestamp, setWalkInTimestamp] = React.useState<Date | null>(
    null
  );
  const [walkInSubmitting, setWalkInSubmitting] = React.useState(false);
  const [walkInError, setWalkInError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!walkInOpen) return;
    const timer = setInterval(() => {
      setWalkInTimestamp(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [walkInOpen]);

  function openWalkInDialog(): void {
    setWalkInError(null);
    setWalkInName("");
    setWalkInPhone("");
    setWalkInAge("");
    setWalkInGender("");
    setWalkInDoctorId("");
    setWalkInTimestamp(new Date());
    setWalkInOpen(true);
  }

  const fetchLatestQueue = React.useCallback(async (): Promise<void> => {
    const res = await fetch("/api/receptionist/appointments", {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      appointments?: ReceptionistAppointmentItem[];
      doctors?: HospitalDoctorOption[];
      summary?: { availableBeds: number };
    };
    if (data.appointments) {
      const nextList = data.appointments;
      const { groups: nextGroups } = buildDoctorQueues(nextList);
      const prevMap = prevCurrentByDoctorRef.current;
      const completedIds = new Set(
        nextList.filter((a) => a.status === "COMPLETED").map((a) => a.id)
      );

      const triggeredAlerts: NextCallNotification[] = [];
      const nextMap = new Map<string, string>();

      for (const group of nextGroups) {
        nextMap.set(group.doctorId, group.current.id);
        const prevApptId = prevMap.get(group.doctorId);
        // Trigger a live call-next alert when the doctor's previous #1 was marked COMPLETED and a new #1 stepped up!
        if (
          prevApptId &&
          prevApptId !== group.current.id &&
          completedIds.has(prevApptId)
        ) {
          triggeredAlerts.push({
            appointmentId: group.current.id,
            doctorName: group.doctorName,
            patientName: group.current.patient.name,
            appointmentNumber: group.current.appointmentNumber,
            phone: group.current.patient.phone,
          });
        }
      }

      prevCurrentByDoctorRef.current = nextMap;
      if (triggeredAlerts.length > 0) {
        setCallAlerts(triggeredAlerts);
      }
      setAppointments(nextList);
    }
    if (data.doctors) {
      setDoctors(data.doctors);
    }
    if (data.summary) {
      setAvailableBeds(data.summary.availableBeds);
    }
  }, []);

  const { isSyncing, lastSyncedAt, syncNow } = useLiveSync({
    onSync: fetchLatestQueue,
    intervalMs: 5000,
  });

  const { groups: doctorQueues, positionByApptId } = React.useMemo(
    () => buildDoctorQueues(appointments),
    [appointments]
  );

  const pendingCount = appointments.filter((a) => a.status === "PENDING").length;
  const acceptedCount = appointments.filter(
    (a) => a.status === "ACCEPTED"
  ).length;

  const metrics = [
    {
      label: "Pending Requests",
      value: pendingCount,
      icon: Clock,
      href: "/receptionist",
    },
    {
      label: "Accepted Bookings",
      value: acceptedCount,
      icon: ClipboardList,
      href: "/receptionist",
    },
    {
      label: "Available Beds",
      value: availableBeds,
      icon: BedDouble,
      href: "/receptionist/beds",
    },
  ];

  const visible = appointments.filter((item) => {
    if (typeFilter !== "ALL" && item.type !== typeFilter) return false;
    if (statusFilter === "CLOSED") {
      if (item.status !== "REJECTED" && item.status !== "CANCELLED") {
        return false;
      }
    } else if (statusFilter !== "ALL" && item.status !== statusFilter) {
      return false;
    }

    const q = queueQuery.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      item.appointmentNumber,
      item.patient.name,
      item.patient.phone ?? "",
      item.patient.email,
      item.doctor?.name ?? "",
      item.bed?.label ?? "",
      item.reason ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  async function handleCreateWalkIn(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setWalkInError(null);
    setError(null);
    setFeedback(null);
    setWalkInSubmitting(true);

    try {
      const res = await fetch("/api/receptionist/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientName: walkInName,
          patientPhone: walkInPhone,
          patientAge: Number(walkInAge),
          patientGender: walkInGender,
          doctorId: walkInDoctorId,
        }),
      });
      const data = (await res.json()) as {
        appointment?: ReceptionistAppointmentItem;
        queueNumber?: number | null;
        error?: string;
      };

      if (!res.ok || !data.appointment) {
        setWalkInError(
          data.error ?? "Unable to add walk-in appointment to the queue."
        );
        return;
      }

      const created = data.appointment;
      setAppointments((prev) => [created, ...prev]);
      setWalkInOpen(false);
      setRecentWalkInId(created.id);
      const docPart = created.doctor ? ` with ${created.doctor.name}` : "";
      const queuePart = data.queueNumber
        ? ` · Queue #${data.queueNumber}`
        : "";
      setFeedback(
        `Walk-in appointment ${created.appointmentNumber} added for ${created.patient.name}${docPart}${queuePart}. Vital signs and visiting reason are optional.`
      );
      void fetchLatestQueue();
      router.refresh();
    } catch {
      setWalkInError("Network error while creating walk-in appointment.");
    } finally {
      setWalkInSubmitting(false);
    }
  }

  async function handleSaveVitals(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!vitalsTarget) return;

    const trimmedBp = vitalBp.trim();
    const trimmedWeight = vitalWeight.trim();
    const trimmedPulse = vitalPulse.trim();
    const trimmedSugar = vitalSugar.trim();

    setVitalsError(null);
    setError(null);
    setFeedback(null);
    setRecentWalkInId(null);
    setVitalsSubmitting(true);

    const targetAppt = vitalsTarget;

    try {
      const vitalsRes = await fetch(
        `/api/receptionist/appointments/${targetAppt.id}/vitals`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            updateVitals: true,
            bp: trimmedBp === "" ? null : trimmedBp,
            weightKg: trimmedWeight === "" ? null : trimmedWeight,
            pulse: trimmedPulse === "" ? null : trimmedPulse,
            sugar: trimmedSugar === "" ? null : trimmedSugar,
          }),
        }
      );

      const vitalsData = (await vitalsRes.json()) as SaveVitalsResult & {
        error?: string;
      };

      if (!vitalsRes.ok || !vitalsData.vitals) {
        setVitalsError(
          vitalsData.error ??
            "Please check the vital signs entered (e.g. BP 120/80, Weight in kg)."
        );
        return;
      }

      setAppointments((prev) =>
        prev.map((a) => {
          if (a.id === targetAppt.id) {
            return {
              ...a,
              vitals: vitalsData.vitals,
            };
          }
          if (a.patient.id === targetAppt.patient.id) {
            return {
              ...a,
              vitals: {
                ...vitalsData.vitals,
                recordedForThisVisit: false,
              },
            };
          }
          return a;
        })
      );

      const summaryParts: string[] = [];
      if (vitalsData.vitals.bp) {
        summaryParts.push(`BP ${vitalsData.vitals.bp} mmHg`);
      }
      if (vitalsData.vitals.weightKg !== null) {
        summaryParts.push(
          `Wt ${formatWeightDisplay(vitalsData.vitals.weightKg)}`
        );
      }
      if (vitalsData.vitals.pulse !== null) {
        summaryParts.push(`Pulse ${vitalsData.vitals.pulse} BPM`);
      }
      if (vitalsData.vitals.sugar !== null) {
        summaryParts.push(`Sugar ${vitalsData.vitals.sugar} mg/dL`);
      }
      const replaceNote = vitalsData.replacedPrevious
        ? " (updated previous visit vitals in-place)"
        : "";

      setFeedback(
        summaryParts.length > 0
          ? `Vital signs saved for ${targetAppt.patient.name} (${summaryParts.join(", ")})${replaceNote} — synced live to doctor.`
          : `Vital signs cleared for ${targetAppt.patient.name}.`
      );
      setVitalsTarget(null);
      void fetchLatestQueue();
      router.refresh();
    } catch {
      setVitalsError("Network error while saving patient vital signs.");
    } finally {
      setVitalsSubmitting(false);
    }
  }

  async function handleSaveReason(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!reasonTarget) return;

    const trimmedReason = reasonDraft.trim();

    setReasonError(null);
    setError(null);
    setFeedback(null);
    setRecentWalkInId(null);
    setReasonSubmitting(true);

    const targetAppt = reasonTarget;

    try {
      const res = await fetch(
        `/api/receptionist/appointments/${targetAppt.id}/vitals`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: trimmedReason === "" ? null : trimmedReason,
          }),
        }
      );

      const data = (await res.json()) as SaveVitalsResult & {
        error?: string;
      };

      if (!res.ok) {
        setReasonError(
          data.error ?? "Unable to save visiting reason. Please try again."
        );
        return;
      }

      setAppointments((prev) =>
        prev.map((a) =>
          a.id === targetAppt.id
            ? {
                ...a,
                reason: data.reason,
              }
            : a
        )
      );

      setFeedback(
        data.reason
          ? `Visiting reason saved for ${targetAppt.patient.name} — synced live to doctor.`
          : `Visiting reason cleared for ${targetAppt.patient.name}.`
      );
      setReasonTarget(null);
      void fetchLatestQueue();
      router.refresh();
    } catch {
      setReasonError("Network error while saving visiting reason.");
    } finally {
      setReasonSubmitting(false);
    }
  }

  async function handleStatusAction(
    appointmentId: string,
    nextStatus: "ACCEPTED" | "REJECTED"
  ): Promise<void> {
    setError(null);
    setFeedback(null);
    setRecentWalkInId(null);
    setBusyId(appointmentId);

    try {
      const res = await fetch(
        `/api/receptionist/appointments/${appointmentId}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            notes: "",
          }),
        }
      );
      const data = (await res.json()) as StatusUpdateResult & {
        error?: string;
      };

      if (!res.ok) {
        setError(data.error ?? "Unable to update appointment status.");
        return;
      }

      setAppointments((prev) =>
        prev.map((a) => {
          const updatedBed =
            a.bed && data.bedSync && a.bed.id === data.bedSync.bedId
              ? {
                  ...a.bed,
                  status: data.bedSync.newBedStatus,
                  availableCount: data.bedSync.availableCount,
                  occupiedCount: data.bedSync.occupiedCount,
                  totalCount: data.bedSync.totalCount,
                }
              : a.bed;

          if (a.id !== appointmentId) {
            return updatedBed === a.bed ? a : { ...a, bed: updatedBed };
          }
          return {
            ...a,
            status: data.status,
            notes: data.notes,
            bed: updatedBed,
          };
        })
      );

      const bedNote = data.bedSync
        ? ` · ${data.bedSync.categoryLabel} updated to ${data.bedSync.availableCount}/${data.bedSync.totalCount} available`
        : "";
      setFeedback(
        data.status === "ACCEPTED"
          ? `${data.appointmentNumber} accepted and moved to Accepted${bedNote} — it will automatically move to Completed once the doctor finishes.`
          : `${data.appointmentNumber} marked REJECTED (reflected live on Patient portal).`
      );
      void fetchLatestQueue();
      router.refresh();
    } catch {
      setError("Network error while updating appointment status.");
    } finally {
      setBusyId(null);
    }
  }

  const autoDateDisplay = walkInTimestamp
    ? walkInTimestamp.toLocaleDateString("en-IN", { dateStyle: "medium" })
    : "—";
  const autoTimeDisplay = walkInTimestamp
    ? walkInTimestamp.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

  return (
    <div className="space-y-7">
      <LiveSyncBadge
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncNow={syncNow}
      />

      {/* Top KPI Summary Strip with Clean Bottom Divider Line */}
      <section className="border-b border-slate-300/50 pb-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {metrics.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.label}
                href={m.href}
                className="glass-panel flex flex-col justify-between gap-2.5 p-5 transition-all duration-150 hover:-translate-y-0.5 hover:bg-white/60"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                  <span className="text-xs font-bold tracking-wide text-[#475569] uppercase">
                    {m.label}
                  </span>
                  <Icon className="size-4 text-[#00685F]" />
                </div>
                <p className="font-sans text-3xl leading-none font-extrabold tracking-tight tabular-nums text-[#0F172A]">
                  {m.value}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Live "Call Next Patient" Waiting Room Board with Clean Section Divider */}
      {doctorQueues.length > 0 && (
        <section className="space-y-4 border-b border-slate-300/50 pb-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 className="flex items-center gap-2 font-sans text-lg font-extrabold tracking-tight text-[#0F172A] sm:text-xl">
                <BellRing className="size-5 text-[#00685F]" />
                Waiting Area Call Board
              </h2>
              <p className="text-xs font-medium text-[#475569]">
                Live order per doctor — next patient automatically promotes to{" "}
                <strong className="text-[#003732]">Call Now</strong> when the
                doctor completes the current consultation.
              </p>
            </div>
          </div>

          {callAlerts.length > 0 && (
            <div className="space-y-2">
              {callAlerts.map((alert, idx) => (
                <div
                  key={`${alert.appointmentNumber}-${idx}`}
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#00685F] bg-[#E6F4F1]/95 px-5 py-3.5 shadow-lg shadow-[#00685F]/15"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#00685F] text-white">
                      <BellRing className="size-4 animate-bounce" />
                    </span>
                    <div className="text-sm">
                      <p className="font-bold text-[#003732]">
                        {alert.doctorName} is ready — Call{" "}
                        <span className="underline">{alert.patientName}</span> (
                        <span className="font-mono">
                          {alert.appointmentNumber}
                        </span>
                        ) from the waiting area!
                      </p>
                      {alert.phone && (
                        <p className="font-mono text-xs text-[#475569]">
                          Phone: {alert.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const matched = appointments.find(
                        (a) => a.id === alert.appointmentId
                      );
                      if (!matched) {
                        return null;
                      }
                      const hasVitals =
                        matched.vitals.recordedForThisVisit &&
                        hasAnyVitals(matched.vitals);
                      const hasReason = Boolean(matched.reason?.trim());
                      return (
                        <>
                          <button
                            type="button"
                            onClick={() => openVitalsDialog(matched)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/90 bg-white/90 px-3 py-1.5 text-xs font-bold text-[#1E293B] shadow-xs transition-colors hover:border-[#00685F]/50 hover:bg-white hover:text-[#003732]"
                          >
                            <Activity className="size-3.5 text-[#00685F]" />
                            {hasVitals ? "Edit Vitals" : "Add Vitals"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openReasonDialog(matched)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/90 bg-white/90 px-3 py-1.5 text-xs font-bold text-[#1E293B] shadow-xs transition-colors hover:border-[#00685F]/50 hover:bg-white hover:text-[#003732]"
                          >
                            <FileText className="size-3.5 text-[#00685F]" />
                            {hasReason ? "Edit Reason" : "Add Reason"}
                          </button>
                        </>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() =>
                        setCallAlerts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="glass-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <X className="size-3.5" />
                      Got It
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {doctorQueues.map((group) => (
              <div
                key={group.doctorId}
                className="glass-card flex flex-col gap-4 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/70 pb-3">
                  <div className="flex items-center gap-2">
                    <div className="flex size-9 items-center justify-center rounded-full bg-[#00685F]/15 text-[#00685F]">
                      <Stethoscope className="size-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#0F172A]">
                        {group.doctorName}
                      </p>
                      <p className="text-xs text-[#475569]">
                        {group.specialization}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-white/85 bg-white/60 px-3 py-1 font-mono text-xs font-bold text-[#003732]">
                    {group.totalInQueue} in queue
                  </span>
                </div>

                {/* #1 Current / Call Now Patient */}
                <div className="space-y-3 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/85 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00685F] px-3.5 py-1 text-xs font-bold text-white">
                      <span className="size-2 animate-pulse rounded-full bg-emerald-300" />
                      #1 CALL NOW · SEND TO DOCTOR
                    </span>
                    <span className="font-mono text-sm font-bold text-[#003732]">
                      {group.current.appointmentNumber}
                    </span>
                  </div>
                  <p className="text-xl font-bold text-[#0F172A]">
                    {group.current.patient.name}
                  </p>
                  {group.current.reason && (
                    <div className="flex items-start gap-2 text-base leading-snug text-[#0F172A]">
                      <span className="mt-2 size-2 shrink-0 rounded-full bg-[#00685F]" />
                      <span>
                        <strong className="text-[#475569]">
                          Reason for Visit:
                        </strong>{" "}
                        <strong className="text-[#0F172A]">
                          {group.current.reason}
                        </strong>
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#00685F]/15 pt-2.5 font-mono text-sm font-semibold text-[#003732]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="size-3.5 text-[#00685F]" />
                      {new Date(group.current.scheduledAt).toLocaleString(
                        "en-IN",
                        { dateStyle: "medium", timeStyle: "short" }
                      )}
                    </span>
                    {group.current.patient.phone && (
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="size-3.5 text-[#00685F]" />
                        {group.current.patient.phone}
                      </span>
                    )}
                  </div>

                  {/* Recorded Vital Signs Strip on #1 CALL NOW (shown only when recorded) */}
                  {group.current.vitals.recordedForThisVisit &&
                    hasAnyVitals(group.current.vitals) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#A7DFC6] bg-white/85 px-3.5 py-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-extrabold tracking-wide text-[#135D41] uppercase">
                          <Activity className="size-3.5 text-[#1E7A56]" />
                          Vitals:
                        </span>
                        {group.current.vitals.bp && (
                          <span className="font-mono font-bold text-[#0F172A]">
                            BP {group.current.vitals.bp} mmHg
                          </span>
                        )}
                        {group.current.vitals.weightKg !== null && (
                          <span className="font-mono font-bold text-[#0F172A]">
                            Wt{" "}
                            {formatWeightDisplay(group.current.vitals.weightKg)}
                          </span>
                        )}
                        {group.current.vitals.pulse !== null && (
                          <span className="font-mono font-semibold text-[#334155]">
                            Pulse {group.current.vitals.pulse} BPM
                          </span>
                        )}
                        {group.current.vitals.sugar !== null && (
                          <span className="font-mono font-semibold text-[#334155]">
                            Sugar {group.current.vitals.sugar} mg/dL
                          </span>
                        )}
                      </div>
                    )}

                  {/* Normal-colored Optional Pre-Visit Notice with BOTH Vitals & Reason Buttons */}
                  {(() => {
                    const currentHasVitals =
                      group.current.vitals.recordedForThisVisit &&
                      hasAnyVitals(group.current.vitals);
                    const currentHasReason = Boolean(
                      group.current.reason?.trim()
                    );
                    const noticeText =
                      !currentHasVitals && !currentHasReason
                        ? "Vital signs & visiting reason (Optional)"
                        : !currentHasVitals
                          ? "Vital signs not added yet (Optional)"
                          : !currentHasReason
                            ? "Visiting reason not added yet (Optional)"
                            : "Pre-consultation details recorded";
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#334155]">
                          <Info className="size-3.5 shrink-0 text-[#00685F]" />
                          {noticeText}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openVitalsDialog(group.current)}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-white px-3 py-1 text-[11px] font-bold text-[#1E293B] shadow-2xs transition-colors hover:border-[#00685F]/50 hover:bg-[#E6F4F1]/70 hover:text-[#003732]"
                          >
                            <Activity className="size-3 text-[#00685F]" />
                            {currentHasVitals ? "Edit Vitals" : "Add Vitals"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openReasonDialog(group.current)}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-white px-3 py-1 text-[11px] font-bold text-[#1E293B] shadow-2xs transition-colors hover:border-[#00685F]/50 hover:bg-[#E6F4F1]/70 hover:text-[#003732]"
                          >
                            <FileText className="size-3 text-[#00685F]" />
                            {currentHasReason ? "Edit Reason" : "Add Reason"}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* #2 Up Next in Waiting Area */}
                {group.upNext ? (
                  <div className="glass-inset flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 text-sm">
                    <div className="space-y-1">
                      <span className="inline-block rounded-full bg-[#E7F2FF] px-3 py-0.5 text-[11px] font-bold text-[#00476E]">
                        #2 UP NEXT IN WAITING AREA
                      </span>
                      <p className="text-base font-bold text-[#0F172A]">
                        {group.upNext.patient.name}{" "}
                        <span className="font-mono text-xs font-semibold text-[#475569]">
                          ({group.upNext.appointmentNumber})
                        </span>
                      </p>
                      {group.upNext.patient.phone && (
                        <p className="font-mono text-xs font-semibold text-[#00685F]">
                          {group.upNext.patient.phone}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openVitalsDialog(group.upNext!)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#1E293B] transition-colors hover:border-[#00685F]/50 hover:bg-[#E6F4F1]/70 hover:text-[#003732]"
                      >
                        <Activity className="size-3 text-[#00685F]" />
                        {group.upNext.vitals.recordedForThisVisit &&
                        hasAnyVitals(group.upNext.vitals)
                          ? "Edit Vitals"
                          : "Add Vitals"}
                      </button>
                      <button
                        type="button"
                        onClick={() => openReasonDialog(group.upNext!)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#1E293B] transition-colors hover:border-[#00685F]/50 hover:bg-[#E6F4F1]/70 hover:text-[#003732]"
                      >
                        <FileText className="size-3 text-[#00685F]" />
                        {group.upNext.reason?.trim()
                          ? "Edit Reason"
                          : "Add Reason"}
                      </button>
                      {group.totalInQueue > 2 && (
                        <span className="rounded-full bg-white/70 px-3 py-1 font-mono text-xs font-bold text-[#475569]">
                          +{group.totalInQueue - 2} more waiting
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-[#475569]">
                    No additional patients waiting for {group.doctorName} after{" "}
                    <strong className="text-[#0F172A]">
                      {group.current.patient.name}
                    </strong>
                    .
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Appointment Queue Section */}
      <section className="space-y-5">
        {/* Cardless Search Pill + Add Walk-In CTA + Horizontal Icon Tabs */}
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex min-w-0 flex-1 items-center">
              <Search className="pointer-events-none absolute left-4 z-10 size-5 text-[#475569]" />
              <input
                type="search"
                placeholder="Search patient name, phone, token, doctor, or reason..."
                value={queueQuery}
                onChange={(e) => setQueueQuery(e.target.value)}
                className="h-12 w-full rounded-full border border-white/95 bg-white/85 pr-10 pl-12 text-sm font-medium text-[#0F172A] shadow-md shadow-[#00685F]/8 backdrop-blur-xl placeholder:text-[#64748B] transition-all focus:border-[#00685F]/60 focus:bg-white focus:ring-2 focus:ring-[#00685F]/20 focus:outline-none sm:h-[52px] sm:text-base"
              />
              {queueQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQueueQuery("")}
                  className="absolute right-3.5 z-10 flex size-6 items-center justify-center rounded-full bg-slate-200/80 text-[#475569] transition-colors hover:bg-slate-300/80 hover:text-[#0F172A]"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={openWalkInDialog}
              className="glass-btn-solid h-12 shrink-0 px-5 text-sm sm:h-[52px]"
            >
              <UserPlus className="size-4" />
              Add Walk-In
            </button>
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

          {feedback && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/85 px-4 py-3 text-xs font-bold text-[#003732]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
                <span>{feedback}</span>
              </div>
              {recentWalkInId &&
                (() => {
                  const walkInAppt = appointments.find(
                    (a) => a.id === recentWalkInId
                  );
                  if (!walkInAppt) return null;
                  const hasVitals =
                    walkInAppt.vitals.recordedForThisVisit &&
                    hasAnyVitals(walkInAppt.vitals);
                  const hasReason = Boolean(walkInAppt.reason?.trim());
                  return (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openVitalsDialog(walkInAppt)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-white/95 px-3 py-1 text-[11px] font-bold text-[#1E293B] transition-colors hover:border-[#00685F]/50 hover:text-[#003732]"
                      >
                        <Activity className="size-3 text-[#00685F]" />
                        {hasVitals ? "Edit Vitals" : "Add Vitals"}
                      </button>
                      <button
                        type="button"
                        onClick={() => openReasonDialog(walkInAppt)}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-white/95 px-3 py-1 text-[11px] font-bold text-[#1E293B] transition-colors hover:border-[#00685F]/50 hover:text-[#003732]"
                      >
                        <FileText className="size-3 text-[#00685F]" />
                        {hasReason ? "Edit Reason" : "Add Reason"}
                      </button>
                    </div>
                  );
                })()}
            </div>
          )}

          {/* Horizontal Outline-Icon Status Tabs + Type Switcher with Bottom Divider Line */}
          <div className="border-b border-slate-300/50">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div
                role="tablist"
                aria-label="Appointment queue status"
                className="no-scrollbar flex items-center gap-6 overflow-x-auto pt-1 sm:gap-8"
              >
                {(
                  [
                    {
                      id: "ALL",
                      label: "All",
                      count: appointments.length,
                      icon: Sparkles,
                    },
                    {
                      id: "PENDING",
                      label: "Pending",
                      count: appointments.filter((a) => a.status === "PENDING")
                        .length,
                      icon: Clock,
                    },
                    {
                      id: "ACCEPTED",
                      label: "Accepted",
                      count: appointments.filter((a) => a.status === "ACCEPTED")
                        .length,
                      icon: CalendarCheck2,
                    },
                    {
                      id: "COMPLETED",
                      label: "Completed",
                      count: appointments.filter(
                        (a) => a.status === "COMPLETED"
                      ).length,
                      icon: ClipboardCheck,
                    },
                    {
                      id: "CLOSED",
                      label: "Cancelled",
                      count: appointments.filter(
                        (a) =>
                          a.status === "REJECTED" || a.status === "CANCELLED"
                      ).length,
                      icon: XCircle,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const isActive = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setStatusFilter(tab.id)}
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

              <div className="mb-2.5 flex items-center gap-1 rounded-full border border-white/85 bg-white/55 p-1 backdrop-blur-md">
                {(["ALL", "DOCTOR", "BED"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                      typeFilter === t
                        ? "bg-[#00685F] text-white shadow-sm"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    {t === "ALL"
                      ? "All Types"
                      : t === "DOCTOR"
                        ? "Doctors"
                        : "Beds"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="glass-card flex flex-col items-center gap-2.5 px-6 py-14 text-center">
            <div className="flex size-12 items-center justify-center rounded-full border border-white/80 bg-white/50 text-[#475569]">
              <ClipboardCheck className="size-5" />
            </div>
            <p className="text-base font-bold text-[#0F172A]">
              No Bookings in This View
            </p>
            <p className="max-w-md text-sm text-[#475569]">
              Incoming bookings from the app or walk-in patients added at the
              front desk appear here automatically.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-300/50">
            {visible.map((appt) => {
              const isBusy = busyId === appt.id;
              const scheduledDateObj = new Date(appt.scheduledAt);
              const formattedDateOnly = scheduledDateObj.toLocaleDateString(
                "en-IN",
                { dateStyle: "medium" }
              );
              const formattedTimeOnly = scheduledDateObj.toLocaleTimeString(
                "en-IN",
                { timeStyle: "short" }
              );
              const isPending = appt.status === "PENDING";
              const queuePos = positionByApptId.get(appt.id) ?? null;
              const patientInitial =
                appt.patient.name.trim().charAt(0).toUpperCase() || "P";
              const hasAllergyAlert =
                Boolean(appt.patient.allergies) &&
                appt.patient.allergies!.toLowerCase() !== "none reported" &&
                appt.patient.allergies!.toLowerCase() !== "none";
              const hasRecordedVisitVitals =
                appt.type === "DOCTOR" &&
                appt.vitals.recordedForThisVisit &&
                hasAnyVitals(appt.vitals);
              const hasVisitingReason = Boolean(
                appt.reason && appt.reason.trim()
              );
              const canEditPreVisitDetails =
                appt.type === "DOCTOR" &&
                (appt.status === "PENDING" || appt.status === "ACCEPTED");

              return (
                <article
                  key={appt.id}
                  className="space-y-2 py-3.5 first:pt-1"
                >
                  {/* Row 1: Compact Warm-Gold Avatar + Chips + Uppercase Name (Left) + Actions / Patient History (Right) */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#ECC754] font-sans text-lg font-extrabold text-white shadow-xs">
                        {patientInitial}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-[#334155] uppercase">
                            ({appt.appointmentNumber})
                          </span>
                          {(appt.patient.gender ||
                            appt.patient.age !== null) && (
                            <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-[#334155] uppercase">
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
                          {queuePos === 1 ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1E7A56]/35 bg-[#E8F8F0]/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#135D41] uppercase">
                              <span className="size-1.5 animate-pulse rounded-full bg-[#10B981]" />
                              #1 CALL NOW
                            </span>
                          ) : queuePos === 2 ? (
                            <span className="rounded-full border border-[#0284C7]/35 bg-[#E7F2FF]/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#00476E] uppercase">
                              #2 UP NEXT
                            </span>
                          ) : queuePos !== null ? (
                            <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-[#334155] uppercase">
                              #{queuePos} WAITING
                            </span>
                          ) : appt.status === "PENDING" ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/90 bg-white/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#334155] uppercase">
                              <span className="size-1.5 rounded-full bg-[#00685F]" />
                              PENDING
                            </span>
                          ) : appt.status === "COMPLETED" ? (
                            <span className="rounded-full border border-[#1E7A56]/35 bg-[#E8F8F0]/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#135D41] uppercase">
                              COMPLETED
                            </span>
                          ) : (
                            <span className="rounded-full border border-[#F3B8C8] bg-[#FCEBF0] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#9F1239] uppercase">
                              {appt.status}
                            </span>
                          )}
                          <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#334155] uppercase">
                            {appt.isWalkIn
                              ? "WALK-IN"
                              : appt.type === "BED"
                                ? "BED"
                                : "APP BOOKING"}{" "}
                            · {appt.status}
                          </span>
                        </div>

                        <Link
                          href={`/receptionist/patients/${appt.patient.id}`}
                          className="block truncate font-sans text-lg leading-tight font-extrabold tracking-tight text-[#1E293B] uppercase transition-colors hover:text-[#00685F] sm:text-xl"
                        >
                          {appt.patient.name}
                        </Link>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isPending && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleStatusAction(appt.id, "ACCEPTED")
                            }
                            className="glass-btn-primary h-8 px-3.5 text-xs"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="size-3.5" />
                            )}
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStatusAction(appt.id, "REJECTED")
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3.5 text-xs font-bold text-[#881337] transition-colors hover:bg-[#FFE4E6] disabled:opacity-50"
                          >
                            <XCircle className="size-3.5" />
                            Reject
                          </button>
                        </>
                      )}

                      {canEditPreVisitDetails && (
                        <>
                          <button
                            type="button"
                            onClick={() => openVitalsDialog(appt)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-300/90 bg-white/90 px-3 text-xs font-bold text-[#1E293B] transition-colors hover:border-[#00685F]/50 hover:bg-[#E6F4F1]/70 hover:text-[#003732]"
                          >
                            <Activity className="size-3.5 text-[#00685F]" />
                            {hasRecordedVisitVitals
                              ? "Edit Vitals"
                              : "Add Vitals"}
                          </button>
                          <button
                            type="button"
                            onClick={() => openReasonDialog(appt)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-slate-300/90 bg-white/90 px-3 text-xs font-bold text-[#1E293B] transition-colors hover:border-[#00685F]/50 hover:bg-[#E6F4F1]/70 hover:text-[#003732]"
                          >
                            <FileText className="size-3.5 text-[#00685F]" />
                            {hasVisitingReason ? "Edit Reason" : "Add Reason"}
                          </button>
                        </>
                      )}

                      <Link
                        href={`/receptionist/patients/${appt.patient.id}`}
                        className="inline-flex shrink-0 items-center justify-center rounded-full border border-[#C7DAFA] bg-[#DFE9FC] px-3.5 py-1.5 text-xs font-bold text-[#1D4ED8] transition-colors hover:bg-[#D0E0FC]"
                      >
                        Patient History
                      </Link>
                    </div>
                  </div>

                  {/* Row 2: Green VITAL SIGNS Bar (shown ONLY after receptionist adds vitals) or BED BOOKING Bar */}
                  {hasRecordedVisitVitals ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-[#A7DFC6] bg-[#E8F8F0]/90 px-3.5 py-1.5 backdrop-blur-sm">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#1E293B] uppercase">
                        <Activity className="size-3.5 text-[#1E7A56]" />
                        VITAL SIGNS:
                      </span>

                      {appt.vitals.bp && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
                            BP
                          </span>
                          <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[#135D41]">
                            {appt.vitals.bp} MMHG
                          </span>
                        </div>
                      )}

                      {appt.vitals.pulse !== null && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
                            PULSE
                          </span>
                          <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[#135D41]">
                            {appt.vitals.pulse} BPM
                          </span>
                        </div>
                      )}

                      {appt.vitals.weightKg !== null && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
                            WEIGHT
                          </span>
                          <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[#135D41]">
                            {formatWeightDisplay(appt.vitals.weightKg)}
                          </span>
                        </div>
                      )}

                      {appt.vitals.sugar !== null && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
                            SUGAR
                          </span>
                          <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums text-[#135D41]">
                            {appt.vitals.sugar} mg/dL
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    appt.type === "BED" &&
                    appt.bed && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-[#A7DFC6] bg-[#E8F8F0]/90 px-3.5 py-1.5 backdrop-blur-sm">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-[#1E293B] uppercase">
                          <BedDouble className="size-3.5 text-[#1E7A56]" />
                          BED BOOKING:
                        </span>
                        <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                          {appt.bed.label}
                        </span>
                        <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                          ₹{appt.bed.pricePerDay}/day
                        </span>
                        <span className="rounded-full border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
                          {appt.bed.availableCount}/{appt.bed.totalCount} open
                        </span>
                      </div>
                    )
                  )}

                  {/* Row 3: Slim Frosted White Metadata Strip (PHONE · DATE & TIME · BLOOD · ALLERGIES) */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-1.5 text-xs backdrop-blur-sm">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-bold tracking-wide text-[#64748B] uppercase">
                        PHONE:
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[#0F172A]">
                        {appt.patient.phone || "Not provided"}
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-bold tracking-wide text-[#64748B] uppercase">
                        DATE &amp; TIME:
                      </span>
                      <span className="font-mono font-bold tabular-nums text-[#0F172A]">
                        {formattedDateOnly} · {formattedTimeOnly}
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-bold tracking-wide text-[#64748B] uppercase">
                        BLOOD:
                      </span>
                      <span className="font-mono font-bold text-[#0F172A]">
                        {appt.patient.bloodGroup || "Not recorded"}
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-bold tracking-wide text-[#64748B] uppercase">
                        ALLERGIES:
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          hasAllergyAlert ? "text-[#9F1239]" : "text-[#0F172A]"
                        }`}
                      >
                        {hasAllergyAlert
                          ? appt.patient.allergies
                          : "No known allergies"}
                      </span>
                    </div>
                  </div>

                  {/* Row 4: Red/Blush Complaints / Reason Strip (shown ONLY when a reason has been added) */}
                  {hasVisitingReason && (
                    <div className="flex flex-wrap items-baseline gap-2 rounded-xl border border-[#F3B8C8] bg-[#FCEBF0]/90 px-3.5 py-1.5 backdrop-blur-sm">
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
      </section>

      {/* Walk-In Manual Appointment Modal */}
      <Dialog
        open={walkInOpen}
        onOpenChange={(open) => {
          setWalkInOpen(open);
          if (!open) setWalkInError(null);
        }}
      >
        <DialogContent className="rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl shadow-[#00685F]/15 backdrop-blur-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-sans text-xl font-extrabold tracking-tight text-[#0F172A]">
              Register Walk-In Appointment
            </DialogTitle>
            <DialogDescription className="text-xs text-[#475569]">
              Add a patient visiting the hospital directly into the live
              consultation queue. Date and time are automatically stamped.
            </DialogDescription>
          </DialogHeader>

          {walkInError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3.5 py-2.5 text-xs font-bold text-[#881337]"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
              <span>{walkInError}</span>
            </div>
          )}

          <form onSubmit={handleCreateWalkIn} className="space-y-4">
            {/* Auto-Fetched Live Date & Time */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#00685F]/25 bg-[#E6F4F1]/75 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#003732]">
                <Clock className="size-4 text-[#00685F]" />
                <span>Auto-Fetched Date &amp; Time</span>
              </div>
              <span className="font-mono font-semibold tabular-nums text-[#0F172A]">
                {autoDateDisplay} · {autoTimeDisplay}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#0F172A]">
                  Patient Full Name
                </span>
                <input
                  id="walkin-name"
                  required
                  placeholder="e.g. Rameshbhai Patel"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  className="glass-input h-10 px-3.5 text-sm"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#0F172A]">
                  Phone Number
                </span>
                <input
                  id="walkin-phone"
                  type="tel"
                  required
                  placeholder="e.g. +91-9876543210"
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value)}
                  className="glass-input h-10 px-3.5 font-mono text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#0F172A]">
                  Age (Years)
                </span>
                <input
                  id="walkin-age"
                  type="number"
                  required
                  min={0}
                  max={130}
                  step={1}
                  placeholder="e.g. 32"
                  value={walkInAge}
                  onChange={(e) => setWalkInAge(e.target.value)}
                  className="glass-input h-10 px-3.5 font-mono text-sm"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#0F172A]">Gender</span>
                <select
                  id="walkin-gender"
                  required
                  value={walkInGender}
                  onChange={(e) => setWalkInGender(e.target.value)}
                  className="glass-input h-10 px-3.5 text-sm"
                >
                  <option value="" disabled>
                    Select gender...
                  </option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-[#0F172A]">
                Doctor Preference{" "}
                <span className="font-normal text-[#475569]">(Optional)</span>
              </span>
              <select
                id="walkin-doctor"
                value={walkInDoctorId}
                onChange={(e) => setWalkInDoctorId(e.target.value)}
                className="glass-input h-10 px-3.5 text-sm"
              >
                <option value="">
                  No preference (Auto-assign available doctor)
                </option>
                {doctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name} — {doc.specialization} (₹{doc.consultationFee})
                  </option>
                ))}
              </select>
            </label>

            <p className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-[11px] font-medium text-[#475569]">
              Vital signs and visiting reason are optional — you can add either
              one individually anytime from the queue.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="glass-btn-secondary h-10 px-5 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={walkInSubmitting}
                className="glass-btn-primary h-10 px-6 text-xs"
              >
                {walkInSubmitting ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin" />
                    Adding to Queue...
                  </>
                ) : (
                  <>
                    <UserPlus className="size-3.5" />
                    Add to Queue
                  </>
                )}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Optional Patient Vital Signs Dialog */}
      <Dialog
        open={vitalsTarget !== null}
        onOpenChange={(open) => {
          if (!open && !vitalsSubmitting) {
            setVitalsTarget(null);
            setVitalsError(null);
          }
        }}
      >
        <DialogContent className="rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl shadow-[#00685F]/15 backdrop-blur-2xl sm:max-w-lg">
          {vitalsTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-sans text-xl font-extrabold tracking-tight text-[#0F172A]">
                  <span className="flex size-8 items-center justify-center rounded-full bg-[#E6F4F1] text-[#00685F]">
                    <Activity className="size-4" />
                  </span>
                  {vitalsTarget.vitals.recordedForThisVisit &&
                  hasAnyVitals(vitalsTarget.vitals)
                    ? "Edit Patient Vital Signs"
                    : "Add Patient Vital Signs"}
                </DialogTitle>
                <DialogDescription className="text-xs text-[#475569]">
                  Patient:{" "}
                  <strong className="text-[#0F172A]">
                    {vitalsTarget.patient.name}
                  </strong>{" "}
                  (
                  <span className="font-mono font-semibold text-[#003732]">
                    {vitalsTarget.appointmentNumber}
                  </span>
                  )
                  {vitalsTarget.doctor ? ` · ${vitalsTarget.doctor.name}` : ""}
                </DialogDescription>
              </DialogHeader>

              {/* Normal-colored Optional Info Banner */}
              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/90 px-4 py-3 text-xs text-[#334155]">
                <Info className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
                <div className="space-y-0.5 leading-relaxed">
                  <p className="font-bold text-[#0F172A]">
                    All vital signs are optional
                  </p>
                  <p className="text-[#475569]">
                    Enter whichever readings you have measured (BP, Weight,
                    Pulse, or Sugar) — saved values sync live to the doctor and
                    appear in the queue.
                  </p>
                </div>
              </div>

              {/* Revisit Replacement Notice (Single-row replace, never duplicate) */}
              {hasAnyVitals(vitalsTarget.vitals) &&
                !vitalsTarget.vitals.recordedForThisVisit && (
                  <div className="rounded-2xl border border-[#0284C7]/30 bg-[#E7F2FF]/80 px-4 py-2.5 text-[11px] font-medium text-[#00476E]">
                    <strong>Revisit detected:</strong> Saving fresh vital signs
                    will replace this patient&apos;s previous visit readings
                    in-place — no duplicate row is created.
                  </div>
                )}

              {vitalsError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3.5 py-2.5 text-xs font-bold text-[#881337]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
                  <span>{vitalsError}</span>
                </div>
              )}

              <form onSubmit={handleSaveVitals} className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {/* BP — Optional */}
                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                      <span>
                        BP (Blood Pressure){" "}
                        <span className="font-normal text-[#64748B]">
                          (Optional)
                        </span>
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-[#64748B]">
                        mmHg
                      </span>
                    </span>
                    <input
                      id="vitals-bp"
                      type="text"
                      autoFocus
                      placeholder="e.g. 120/80"
                      value={vitalBp}
                      onChange={(e) => setVitalBp(e.target.value)}
                      className="glass-input h-11 px-3.5 font-mono text-sm font-semibold"
                    />
                  </label>

                  {/* Weight — Optional */}
                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                      <span>
                        Weight{" "}
                        <span className="font-normal text-[#64748B]">
                          (Optional)
                        </span>
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-[#64748B]">
                        kg
                      </span>
                    </span>
                    <input
                      id="vitals-weight"
                      type="number"
                      min={0.5}
                      max={400}
                      step="0.1"
                      placeholder="e.g. 68"
                      value={vitalWeight}
                      onChange={(e) => setVitalWeight(e.target.value)}
                      className="glass-input h-11 px-3.5 font-mono text-sm font-semibold"
                    />
                  </label>

                  {/* Pulse — Optional */}
                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                      <span>
                        Pulse{" "}
                        <span className="font-normal text-[#64748B]">
                          (Optional)
                        </span>
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-[#64748B]">
                        BPM
                      </span>
                    </span>
                    <input
                      id="vitals-pulse"
                      type="number"
                      min={20}
                      max={260}
                      step={1}
                      placeholder="e.g. 78"
                      value={vitalPulse}
                      onChange={(e) => setVitalPulse(e.target.value)}
                      className="glass-input h-11 px-3.5 font-mono text-sm font-semibold"
                    />
                  </label>

                  {/* Sugar — Optional */}
                  <label className="flex flex-col gap-1.5">
                    <span className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                      <span>
                        Sugar{" "}
                        <span className="font-normal text-[#64748B]">
                          (Optional)
                        </span>
                      </span>
                      <span className="font-mono text-[10px] font-semibold text-[#64748B]">
                        mg/dL
                      </span>
                    </span>
                    <input
                      id="vitals-sugar"
                      type="number"
                      min={20}
                      max={900}
                      step={1}
                      placeholder="e.g. 110"
                      value={vitalSugar}
                      onChange={(e) => setVitalSugar(e.target.value)}
                      className="glass-input h-11 px-3.5 font-mono text-sm font-semibold"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={vitalsSubmitting}
                    onClick={() => {
                      setVitalsTarget(null);
                      setVitalsError(null);
                    }}
                    className="glass-btn-secondary h-10 px-5 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={vitalsSubmitting}
                    className="glass-btn-primary h-10 px-6 text-xs"
                  >
                    {vitalsSubmitting ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        Saving Vitals...
                      </>
                    ) : (
                      <>
                        <Activity className="size-3.5" />
                        Save Vital Signs
                      </>
                    )}
                  </button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Optional Visiting Reason / Complaints Dialog */}
      <Dialog
        open={reasonTarget !== null}
        onOpenChange={(open) => {
          if (!open && !reasonSubmitting) {
            setReasonTarget(null);
            setReasonError(null);
          }
        }}
      >
        <DialogContent className="rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl shadow-[#00685F]/15 backdrop-blur-2xl sm:max-w-lg">
          {reasonTarget && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 font-sans text-xl font-extrabold tracking-tight text-[#0F172A]">
                  <span className="flex size-8 items-center justify-center rounded-full bg-[#E6F4F1] text-[#00685F]">
                    <FileText className="size-4" />
                  </span>
                  {reasonTarget.reason?.trim()
                    ? "Edit Visiting Reason"
                    : "Add Visiting Reason"}
                </DialogTitle>
                <DialogDescription className="text-xs text-[#475569]">
                  Patient:{" "}
                  <strong className="text-[#0F172A]">
                    {reasonTarget.patient.name}
                  </strong>{" "}
                  (
                  <span className="font-mono font-semibold text-[#003732]">
                    {reasonTarget.appointmentNumber}
                  </span>
                  )
                  {reasonTarget.doctor ? ` · ${reasonTarget.doctor.name}` : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/90 px-4 py-3 text-xs text-[#334155]">
                <Info className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
                <div className="space-y-0.5 leading-relaxed">
                  <p className="font-bold text-[#0F172A]">
                    Visiting reason is optional
                  </p>
                  <p className="text-[#475569]">
                    Add the patient&apos;s main complaint or reason for visiting
                    — once saved, it displays in the queue and syncs live to the
                    doctor.
                  </p>
                </div>
              </div>

              {reasonError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3.5 py-2.5 text-xs font-bold text-[#881337]"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
                  <span>{reasonError}</span>
                </div>
              )}

              <form onSubmit={handleSaveReason} className="space-y-4">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold text-[#0F172A]">
                    Visiting Reason / Complaints{" "}
                    <span className="font-normal text-[#64748B]">
                      (Optional)
                    </span>
                  </span>
                  <textarea
                    id="appointment-reason-input"
                    autoFocus
                    rows={3}
                    maxLength={300}
                    placeholder="e.g. High fever, chest discomfort, or follow-up consultation..."
                    value={reasonDraft}
                    onChange={(e) => setReasonDraft(e.target.value)}
                    className="glass-input px-3.5 py-2.5 text-sm"
                  />
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={reasonSubmitting}
                    onClick={() => {
                      setReasonTarget(null);
                      setReasonError(null);
                    }}
                    className="glass-btn-secondary h-10 px-5 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reasonSubmitting}
                    className="glass-btn-primary h-10 px-6 text-xs"
                  >
                    {reasonSubmitting ? (
                      <>
                        <Loader2 className="size-3.5 animate-spin" />
                        Saving Reason...
                      </>
                    ) : (
                      <>
                        <FileText className="size-3.5" />
                        Save Reason
                      </>
                    )}
                  </button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
