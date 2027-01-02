"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  BedDouble,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  History,
  LayoutGrid,
  Loader2,
  Pill,
  Play,
  Plus,
  Sparkles,
  Wrench,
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
import { Textarea } from "@/components/ui/textarea";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import type {
  OtBookingView,
  OtDashboardPayload,
  OtRoomView,
} from "@/lib/services/operation-theater";

interface OperationTheaterWorkspaceProps {
  hospitalName: string;
  initialData: OtDashboardPayload;
}

type OtTab = "QUEUE" | "ROOMS" | "HISTORY";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDateTimeSec(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function toLocalDateTimeInput(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 30 * 60_000);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusPill(status: OtBookingView["status"]): {
  label: string;
  className: string;
} {
  switch (status) {
    case "REQUESTED":
      return {
        label: "Requested",
        className: "border-amber-400/60 bg-amber-50 text-amber-900",
      };
    case "SCHEDULED":
      return {
        label: "Scheduled",
        className: "border-sky-400/50 bg-sky-50 text-sky-900",
      };
    case "PRE_OP_READY":
      return {
        label: "Pre-Op Ready",
        className: "border-[#00685F]/40 bg-[#E6F4F1] text-[#003732]",
      };
    case "IN_SURGERY":
      return {
        label: "In Surgery",
        className: "border-[#E11D48]/45 bg-[#FFE4E6] text-[#881337]",
      };
    case "COMPLETED":
      return {
        label: "Completed",
        className: "border-[#00685F]/35 bg-[#00685F] text-white",
      };
    case "CANCELLED":
      return {
        label: "Cancelled",
        className: "border-slate-300 bg-slate-100 text-slate-600",
      };
  }
}

function roomStatusBadge(status: OtRoomView["status"]): {
  label: string;
  className: string;
} {
  switch (status) {
    case "AVAILABLE":
      return {
        label: "Available",
        className: "border-[#00685F]/35 bg-[#E6F4F1] text-[#003732]",
      };
    case "IN_SURGERY":
      return {
        label: "In Surgery",
        className: "border-[#E11D48]/40 bg-[#FFE4E6] text-[#881337]",
      };
    case "STERILIZING":
      return {
        label: "Sterilizing",
        className: "border-amber-400/60 bg-amber-50 text-amber-900",
      };
    case "MAINTENANCE":
      return {
        label: "Maintenance",
        className: "border-slate-300 bg-slate-100 text-slate-700",
      };
  }
}

export function OperationTheaterWorkspace({
  hospitalName,
  initialData,
}: OperationTheaterWorkspaceProps): React.JSX.Element {
  void hospitalName;
  const router = useRouter();
  const [data, setData] = React.useState<OtDashboardPayload>(initialData);
  const [activeTab, setActiveTab] = React.useState<OtTab>("QUEUE");
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState<number | null>(null);

  React.useEffect(() => {
    const initTimer = window.setTimeout(() => setNowMs(Date.now()), 0);
    const interval = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, []);

  // Schedule existing request modal
  const [scheduleTarget, setScheduleTarget] =
    React.useState<OtBookingView | null>(null);
  const [schedRoomId, setSchedRoomId] = React.useState("");
  const [schedStart, setSchedStart] = React.useState("");
  const [schedDuration, setSchedDuration] = React.useState("60");
  const [schedAnesthetist, setSchedAnesthetist] = React.useState("");
  const [schedTeamNotes, setSchedTeamNotes] = React.useState("");
  const [schedPostOpBedId, setSchedPostOpBedId] = React.useState("");
  const [schedOtFee, setSchedOtFee] = React.useState("15000");
  const [schedSurgeonFee, setSchedSurgeonFee] = React.useState("0");
  const [schedAnesFee, setSchedAnesFee] = React.useState("0");
  const [modalError, setModalError] = React.useState<string | null>(null);

  // Complete surgery modal
  const [completeTarget, setCompleteTarget] =
    React.useState<OtBookingView | null>(null);
  const [operativeNotes, setOperativeNotes] = React.useState("");
  const [finalOtFee, setFinalOtFee] = React.useState("15000");
  const [finalSurgeonFee, setFinalSurgeonFee] = React.useState("0");
  const [finalAnesFee, setFinalAnesFee] = React.useState("0");

  // Direct manual OT booking modal
  const [newBookingOpen, setNewBookingOpen] = React.useState(false);
  const [newPatientId, setNewPatientId] = React.useState(
    initialData.patients[0]?.id ?? ""
  );
  const [newDoctorId, setNewDoctorId] = React.useState(
    initialData.doctors[0]?.id ?? ""
  );
  const [newRoomId, setNewRoomId] = React.useState(
    initialData.rooms[0]?.id ?? ""
  );
  const [newProcedure, setNewProcedure] = React.useState("");
  const [newUrgency, setNewUrgency] = React.useState<"PLANNED" | "EMERGENCY">(
    "PLANNED"
  );
  const [newStart, setNewStart] = React.useState(() => toLocalDateTimeInput());
  const [newDuration, setNewDuration] = React.useState("60");
  const [newAnesthetist, setNewAnesthetist] = React.useState("");
  const [newPostOpBedId, setNewPostOpBedId] = React.useState("");
  const [newOtFee, setNewOtFee] = React.useState(
    String(initialData.rooms[0]?.baseRate ?? 15000)
  );
  const [newSurgeonFee, setNewSurgeonFee] = React.useState("0");
  const [newAnesFee, setNewAnesFee] = React.useState("0");
  const [newPreOpNotes, setNewPreOpNotes] = React.useState("");

  // Edit OT room modal
  const [editingRoom, setEditingRoom] = React.useState<OtRoomView | null>(null);
  const [roomName, setRoomName] = React.useState("");
  const [roomRate, setRoomRate] = React.useState("15000");
  const [roomSterilMins, setRoomSterilMins] = React.useState("30");

  const syncDashboard = React.useCallback(async (): Promise<void> => {
    const res = await fetch("/api/receptionist/ot", { cache: "no-store" });
    if (res.status === 403) {
      router.push("/receptionist");
      return;
    }
    if (!res.ok) return;
    const next = (await res.json()) as OtDashboardPayload;
    setData(next);
  }, [router]);

  const { isSyncing, lastSyncedAt, syncNow } = useLiveSync({
    onSync: syncDashboard,
    intervalMs: 5000,
  });

  const activeBookings = React.useMemo(
    () =>
      data.bookings.filter(
        (b) => b.status !== "COMPLETED" && b.status !== "CANCELLED"
      ),
    [data.bookings]
  );

  const historyBookings = React.useMemo(
    () =>
      data.bookings.filter(
        (b) => b.status === "COMPLETED" || b.status === "CANCELLED"
      ),
    [data.bookings]
  );

  function openScheduleModal(b: OtBookingView): void {
    setModalError(null);
    const defaultRoom =
      b.otRoom?.id ??
      data.rooms.find((r) => r.status === "AVAILABLE")?.id ??
      data.rooms[0]?.id ??
      "";
    const roomObj = data.rooms.find((r) => r.id === defaultRoom);
    setScheduleTarget(b);
    setSchedRoomId(defaultRoom);
    setSchedStart(toLocalDateTimeInput(b.scheduledStart));
    setSchedDuration(String(b.estimatedMinutes || 60));
    setSchedAnesthetist(b.anesthetistName ?? "");
    setSchedTeamNotes(b.otTeamNotes ?? "");
    setSchedPostOpBedId(b.postOpBed?.id ?? "");
    setSchedOtFee(String(b.otRoomFee || roomObj?.baseRate || 15000));
    setSchedSurgeonFee(String(b.surgeonFee || 0));
    setSchedAnesFee(String(b.anesthetistFee || 0));
  }

  function openCompleteModal(b: OtBookingView): void {
    setModalError(null);
    setCompleteTarget(b);
    setOperativeNotes(b.operativeNotes ?? "");
    setFinalOtFee(String(b.otRoomFee));
    setFinalSurgeonFee(String(b.surgeonFee));
    setFinalAnesFee(String(b.anesthetistFee));
  }

  function openEditRoom(r: OtRoomView): void {
    setModalError(null);
    setEditingRoom(r);
    setRoomName(r.name);
    setRoomRate(String(r.baseRate));
    setRoomSterilMins(String(r.sterilizationMinutes));
  }

  async function runBookingAction(
    bookingId: string,
    payload: Record<string, unknown>,
    successText: string
  ): Promise<boolean> {
    setError(null);
    setModalError(null);
    setSuccessMsg(null);
    setBusyId(bookingId);
    try {
      const res = await fetch(`/api/receptionist/ot/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        booking?: OtBookingView;
        error?: string;
      };
      if (!res.ok || !json.booking) {
        const msg = json.error ?? "Unable to update surgery status.";
        setError(msg);
        setModalError(msg);
        return false;
      }
      setSuccessMsg(successText);
      await syncDashboard();
      router.refresh();
      return true;
    } catch {
      const msg = "Network error while updating Operation Theater.";
      setError(msg);
      setModalError(msg);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleScheduleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!scheduleTarget) return;
    const ok = await runBookingAction(
      scheduleTarget.id,
      {
        action: "SCHEDULE",
        otRoomId: schedRoomId,
        scheduledStart: new Date(schedStart).toISOString(),
        estimatedMinutes: Number(schedDuration) || 60,
        anesthetistName: schedAnesthetist,
        otTeamNotes: schedTeamNotes,
        postOpBedId: schedPostOpBedId,
        otRoomFee: Math.max(0, Number(schedOtFee) || 0),
        surgeonFee: Math.max(0, Number(schedSurgeonFee) || 0),
        anesthetistFee: Math.max(0, Number(schedAnesFee) || 0),
      },
      `Scheduled ${scheduleTarget.otNumber} (${scheduleTarget.procedureName}) with conflict check passed.`
    );
    if (ok) setScheduleTarget(null);
  }

  async function handleCompleteSubmit(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    if (!completeTarget) return;
    const ok = await runBookingAction(
      completeTarget.id,
      {
        action: "COMPLETE",
        operativeNotes,
        otRoomFee: Math.max(0, Number(finalOtFee) || 0),
        surgeonFee: Math.max(0, Number(finalSurgeonFee) || 0),
        anesthetistFee: Math.max(0, Number(finalAnesFee) || 0),
      },
      `Completed ${completeTarget.otNumber} — OT room locked for sterilization${
        completeTarget.postOpBed
          ? `, patient transferred to ${completeTarget.postOpBed.bedNumber}`
          : ", billing synced automatically"
      }.`
    );
    if (ok) setCompleteTarget(null);
  }

  async function handleDirectOtSubmit(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setModalError(null);
    setError(null);
    setSuccessMsg(null);
    setBusyId("new-ot");
    try {
      const res = await fetch("/api/receptionist/ot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: newPatientId,
          doctorId: newDoctorId,
          otRoomId: newRoomId,
          procedureName: newProcedure,
          urgency: newUrgency,
          scheduledStart: new Date(newStart).toISOString(),
          estimatedMinutes: Number(newDuration) || 60,
          anesthetistName: newAnesthetist,
          postOpBedId: newPostOpBedId,
          otRoomFee: Math.max(0, Number(newOtFee) || 0),
          surgeonFee: Math.max(0, Number(newSurgeonFee) || 0),
          anesthetistFee: Math.max(0, Number(newAnesFee) || 0),
          preOpNotes: newPreOpNotes,
        }),
      });
      const json = (await res.json()) as {
        booking?: OtBookingView;
        error?: string;
      };
      if (!res.ok || !json.booking) {
        setModalError(json.error ?? "Unable to schedule Operation Theater.");
        return;
      }
      setNewBookingOpen(false);
      setNewProcedure("");
      setNewPreOpNotes("");
      setSuccessMsg(
        `Scheduled ${json.booking.otNumber} (${json.booking.procedureName}) in ${json.booking.otRoom?.roomNumber ?? "OT"}.`
      );
      await syncDashboard();
      router.refresh();
    } catch {
      setModalError("Network error while scheduling Operation Theater.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateRoom(
    roomId: string,
    payload: Record<string, unknown>,
    msg: string
  ): Promise<boolean> {
    setError(null);
    setModalError(null);
    setSuccessMsg(null);
    setBusyId(roomId);
    try {
      const res = await fetch(`/api/receptionist/ot/rooms/${roomId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        const errText = json.error ?? "Unable to update OT room.";
        setError(errText);
        setModalError(errText);
        return false;
      }
      setSuccessMsg(msg);
      await syncDashboard();
      return true;
    } catch {
      setError("Network error while updating OT room.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <LiveSyncBadge
        isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onSyncNow={syncNow}
      />

      {/* Top KPI Strip + Direct Schedule Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            {
              label: "OT Rooms",
              value: data.summary.totalRooms,
              tone: "text-[#0F172A]",
            },
            {
              label: "Available",
              value: data.summary.availableRooms,
              tone: "text-[#00685F]",
            },
            {
              label: "In Surgery",
              value: data.summary.inSurgeryRooms,
              tone: "text-[#E11D48]",
            },
            {
              label: "Sterilizing",
              value: data.summary.sterilizingRooms,
              tone: "text-amber-700",
            },
            {
              label: "Doctor Requests",
              value: data.summary.requestedCount,
              tone: "text-sky-700",
            },
          ].map((kpi) => (
            <div key={kpi.label} className="glass-card px-4 py-3">
              <p className="text-[10px] font-bold tracking-wider text-[#475569] uppercase">
                {kpi.label}
              </p>
              <p
                className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${kpi.tone}`}
              >
                {kpi.value}
              </p>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setModalError(null);
            setNewStart(toLocalDateTimeInput());
            setNewBookingOpen(true);
          }}
          className="glass-btn-solid h-11 shrink-0 px-5 text-xs"
        >
          <Plus className="size-4" />
          Schedule OT Directly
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
      {successMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/85 px-4 py-3 text-xs font-bold text-[#003732]">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Horizontal Slide Tabs */}
      <div className="border-b border-slate-300/50">
        <div
          role="tablist"
          aria-label="Operation Theater views"
          className="no-scrollbar flex items-center gap-8 overflow-x-auto pt-1 sm:gap-10"
        >
          {(
            [
              {
                id: "QUEUE",
                label: "OT Queue & Schedule",
                count: activeBookings.length,
                icon: Activity,
              },
              {
                id: "ROOMS",
                label: "OT Rooms & Sterilization",
                count: data.rooms.length,
                icon: LayoutGrid,
              },
              {
                id: "HISTORY",
                label: "Completed & History",
                count: historyBookings.length,
                icon: History,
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
                className={`group relative flex shrink-0 cursor-pointer flex-col items-center gap-1.5 px-1 pt-1 pb-3 transition-colors ${
                  isActive
                    ? "text-[#0F172A]"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <Icon
                  strokeWidth={isActive ? 2.1 : 1.6}
                  className={`size-5 ${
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
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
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

      {/* Tab 1: Active OT Queue & Schedule */}
      {activeTab === "QUEUE" && (
        <div className="space-y-4">
          {activeBookings.length === 0 ? (
            <div className="glass-card flex flex-col items-center gap-2 px-6 py-14 text-center">
              <Activity className="size-8 text-[#00685F]" />
              <p className="text-base font-extrabold text-[#0F172A]">
                No Active OT Requests or Scheduled Surgeries
              </p>
              <p className="max-w-md text-xs text-[#475569]">
                When a doctor clicks <strong>Schedule Surgery (OT)</strong>{" "}
                during a consultation or for an admitted patient, or when you
                schedule one directly above, it appears here automatically.
              </p>
            </div>
          ) : (
            activeBookings.map((b) => {
              const pill = statusPill(b.status);
              const isBusy = busyId === b.id;
              return (
                <article
                  key={b.id}
                  className="glass-card space-y-4 p-5 transition-all"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#003732]">
                          {b.otNumber}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${pill.className}`}
                        >
                          {pill.label}
                        </span>
                        {b.urgency === "EMERGENCY" && (
                          <span className="rounded-full bg-[#E11D48] px-2.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                            EMERGENCY OT
                          </span>
                        )}
                        {b.otRoom && (
                          <span className="rounded-full border border-[#00685F]/25 bg-white/80 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#0F172A]">
                            {b.otRoom.roomNumber} · {b.otRoom.name}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-[#0F172A]">
                        {b.procedureName}
                      </h3>
                      <p className="text-xs text-[#475569]">
                        Patient:{" "}
                        <strong className="text-[#0F172A]">
                          {b.patient.name}
                        </strong>
                        {b.patient.phone ? ` (${b.patient.phone})` : ""} ·
                        Surgeon:{" "}
                        <strong className="text-[#0F172A]">
                          {b.doctor.name}
                        </strong>{" "}
                        ({b.doctor.specialization})
                        {b.anesthetistName
                          ? ` · Anesthetist: ${b.anesthetistName}`
                          : ""}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-0.5 font-mono text-[11px] text-[#334155]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="size-3.5 text-[#00685F]" />
                          {b.scheduledStart
                            ? `${formatDateTime(b.scheduledStart)} (${b.estimatedMinutes} min)`
                            : `Unscheduled (${b.estimatedMinutes} min)`}
                        </span>
                        {b.actualStartAt && (
                          <span className="inline-flex items-center gap-1 font-bold text-[#E11D48]">
                            <Clock className="size-3.5" />
                            Started: {formatDateTimeSec(b.actualStartAt)}
                          </span>
                        )}
                        {b.postOpBed && (
                          <span className="inline-flex items-center gap-1 font-bold text-[#00685F]">
                            <BedDouble className="size-3.5" />
                            Post-Op: {b.postOpBed.bedNumber} (
                            {b.postOpBed.wardLabel})
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Pill className="size-3.5 text-[#00685F]" />
                          Pre-Op Meds:{" "}
                          <strong
                            className={
                              b.pharmacyPreOpStatus === "DISPENSED"
                                ? "text-[#00685F]"
                                : b.pharmacyPreOpStatus === "PENDING"
                                  ? "text-amber-700"
                                  : "text-[#64748B]"
                            }
                          >
                            {b.pharmacyPreOpStatus === "DISPENSED"
                              ? "Dispensed"
                              : b.pharmacyPreOpStatus === "PENDING"
                                ? "Pending in Pharmacy"
                                : "None Ordered"}
                          </strong>
                        </span>
                      </div>
                      {b.preOpNotes && (
                        <p className="rounded-xl border border-white/80 bg-white/60 px-3 py-2 text-xs text-[#334155]">
                          <strong>Pre-Op Notes:</strong> {b.preOpNotes}
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {(b.status === "REQUESTED" ||
                        b.status === "SCHEDULED" ||
                        b.status === "PRE_OP_READY") && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openScheduleModal(b)}
                          className="glass-btn-secondary h-9 px-3.5 text-xs"
                        >
                          <Calendar className="size-3.5 text-[#00685F]" />
                          {b.status === "REQUESTED"
                            ? "Assign OT & Schedule"
                            : "Reschedule / Team"}
                        </button>
                      )}

                      {(b.status === "SCHEDULED" ||
                        b.status === "PRE_OP_READY") && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runBookingAction(
                              b.id,
                              { action: "START" },
                              `Started surgery ${b.otNumber} — exact start timestamp locked.`
                            )
                          }
                          className="glass-btn-solid h-9 px-4 text-xs"
                        >
                          {isBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Play className="size-3.5" />
                          )}
                          Start Surgery
                        </button>
                      )}

                      {b.status === "IN_SURGERY" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openCompleteModal(b)}
                          className="glass-btn-solid h-9 px-4 text-xs"
                        >
                          <ClipboardCheck className="size-3.5" />
                          Complete Surgery
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void runBookingAction(
                            b.id,
                            {
                              action: "CANCEL",
                              cancelReason: "Cancelled by Receptionist",
                            },
                            `Cancelled ${b.otNumber}.`
                          )
                        }
                        className="inline-flex h-9 items-center gap-1 rounded-full border border-[#E11D48]/35 bg-[#FFE4E6]/75 px-3 text-xs font-bold text-[#881337] hover:bg-[#FFE4E6]"
                      >
                        <XCircle className="size-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>

                  {/* Interactive Pre-Op Readiness Checklist (for SCHEDULED / PRE_OP_READY) */}
                  {(b.status === "SCHEDULED" ||
                    b.status === "PRE_OP_READY") && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 text-xs">
                      <span className="font-bold text-[#475569]">
                        Pre-Op Checklist:
                      </span>
                      {(
                        [
                          {
                            key: "preOpVitalsChecked",
                            label: "Vitals Verified",
                            checked: b.preOpVitalsChecked,
                          },
                          {
                            key: "preOpConsentSigned",
                            label: "Consent Signed",
                            checked: b.preOpConsentSigned,
                          },
                          {
                            key: "preOpMedsReady",
                            label: "Pre-Op Meds Ready",
                            checked: b.preOpMedsReady,
                          },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void runBookingAction(
                              b.id,
                              {
                                action: "CHECKLIST",
                                preOpVitalsChecked:
                                  item.key === "preOpVitalsChecked"
                                    ? !b.preOpVitalsChecked
                                    : b.preOpVitalsChecked,
                                preOpConsentSigned:
                                  item.key === "preOpConsentSigned"
                                    ? !b.preOpConsentSigned
                                    : b.preOpConsentSigned,
                                preOpMedsReady:
                                  item.key === "preOpMedsReady"
                                    ? !b.preOpMedsReady
                                    : b.preOpMedsReady,
                              },
                              `Updated pre-op checklist for ${b.otNumber}.`
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-bold transition-colors ${
                            item.checked
                              ? "border-[#00685F]/45 bg-[#E6F4F1] text-[#003732]"
                              : "border-slate-300 bg-white/75 text-[#475569] hover:border-[#00685F]/40"
                          }`}
                        >
                          {item.checked ? (
                            <Check className="size-3.5 text-[#00685F]" />
                          ) : (
                            <span className="size-3 rounded-[3px] border border-slate-400 bg-white" />
                          )}
                          {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Tab 2: OT Rooms & Auto-Sterilization Status */}
      {activeTab === "ROOMS" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {data.rooms.map((room) => {
            const badge = roomStatusBadge(room.status);
            const isBusy = busyId === room.id;
            const minsLeft =
              room.status === "STERILIZING" &&
              room.sterilizingUntil &&
              nowMs !== null
                ? Math.max(
                    1,
                    Math.ceil(
                      (new Date(room.sterilizingUntil).getTime() - nowMs) /
                        60_000
                    )
                  )
                : null;
            return (
              <div key={room.id} className="glass-card space-y-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#003732]">
                        {room.roomNumber}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-extrabold text-[#0F172A]">
                      {room.name}
                    </h3>
                    <p className="mt-0.5 font-mono text-xs text-[#475569]">
                      Base Rate: ₹{room.baseRate.toLocaleString("en-IN")} ·
                      Sterilization Buffer: {room.sterilizationMinutes} min
                    </p>
                  </div>
                </div>

                {room.status === "IN_SURGERY" && room.activeSurgeryOtNumber && (
                  <p className="rounded-xl border border-[#E11D48]/30 bg-[#FFE4E6]/70 px-3 py-2 text-xs font-bold text-[#881337]">
                    Active Case: {room.activeSurgeryOtNumber} —{" "}
                    {room.activeSurgeryProcedure}
                  </p>
                )}

                {room.status === "STERILIZING" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-50/90 px-3 py-2 text-xs font-bold text-amber-900">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="size-3.5" />
                      Auto-sterilization lock · Ready in ~{minsLeft} min
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdateRoom(
                          room.id,
                          { status: "AVAILABLE" },
                          `${room.roomNumber} marked sterilized & available early.`
                        )
                      }
                      className="rounded-full bg-[#00685F] px-3 py-1 text-[11px] font-bold text-white hover:opacity-90"
                    >
                      Mark Ready Early
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEditRoom(room)}
                    className="glass-btn-secondary h-8 px-3 text-xs"
                  >
                    <Wrench className="size-3.5" />
                    Configure Rate &amp; Buffer
                  </button>
                  {room.status === "AVAILABLE" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdateRoom(
                          room.id,
                          { status: "MAINTENANCE" },
                          `${room.roomNumber} set to Maintenance.`
                        )
                      }
                      className="glass-btn-secondary h-8 px-3 text-xs"
                    >
                      Set Maintenance
                    </button>
                  )}
                  {room.status === "MAINTENANCE" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleUpdateRoom(
                          room.id,
                          { status: "AVAILABLE" },
                          `${room.roomNumber} returned to Available.`
                        )
                      }
                      className="glass-btn-solid h-8 px-3 text-xs"
                    >
                      Mark Available
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 3: Completed & Cancelled History */}
      {activeTab === "HISTORY" && (
        <div className="space-y-3">
          {historyBookings.length === 0 ? (
            <div className="glass-card px-6 py-12 text-center text-xs text-[#475569]">
              No completed or cancelled surgeries yet.
            </div>
          ) : (
            historyBookings.map((b) => {
              const pill = statusPill(b.status);
              return (
                <article key={b.id} className="glass-card space-y-2 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-[#003732]">
                        {b.otNumber}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${pill.className}`}
                      >
                        {pill.label}
                      </span>
                      <span className="font-bold text-[#0F172A]">
                        {b.procedureName}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[#00685F]">
                      OT Fee: ₹
                      {(
                        b.otRoomFee +
                        b.surgeonFee +
                        b.anesthetistFee
                      ).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="text-[#475569]">
                    Patient: <strong>{b.patient.name}</strong> · Surgeon:{" "}
                    <strong>{b.doctor.name}</strong>
                    {b.otRoom ? ` · ${b.otRoom.roomNumber}` : ""}
                    {b.actualStartAt
                      ? ` · ${formatDateTimeSec(b.actualStartAt)} → ${formatDateTimeSec(b.actualEndAt)}`
                      : ""}
                  </p>
                  {b.operativeNotes && (
                    <p className="rounded-xl border border-white/80 bg-white/60 px-3 py-2 text-[#334155]">
                      <strong>Operative Notes:</strong> {b.operativeNotes}
                    </p>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Modal 1: Assign OT Room & Schedule */}
      <Dialog
        open={scheduleTarget !== null}
        onOpenChange={(open) => !open && setScheduleTarget(null)}
      >
        <DialogContent className="max-w-lg rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl font-bold text-[#0F172A]">
              Schedule OT — {scheduleTarget?.otNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#475569]">
              {scheduleTarget?.procedureName} for{" "}
              <strong>{scheduleTarget?.patient.name}</strong> (Surgeon:{" "}
              {scheduleTarget?.doctor.name}). Conflicts with OT room sterilization
              and surgeon schedule are checked automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleSubmit} className="mt-2 space-y-3 text-xs">
            {modalError && (
              <div className="rounded-xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3 py-2 font-bold text-[#881337]">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  OT Room *
                </label>
                <select
                  required
                  value={schedRoomId}
                  onChange={(e) => {
                    setSchedRoomId(e.target.value);
                    const rm = data.rooms.find((r) => r.id === e.target.value);
                    if (rm) setSchedOtFee(String(rm.baseRate));
                  }}
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  {data.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.roomNumber} · {r.name} ({r.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Duration (minutes) *
                </label>
                <input
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  required
                  value={schedDuration}
                  onChange={(e) => setSchedDuration(e.target.value)}
                  className="glass-input h-9 w-full px-3 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Start Date &amp; Time *
              </label>
              <input
                type="datetime-local"
                required
                value={schedStart}
                onChange={(e) => setSchedStart(e.target.value)}
                className="glass-input h-9 w-full px-3 font-mono text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Anesthetist Name (optional)
                </label>
                <input
                  placeholder="e.g. Dr. R. Verma"
                  value={schedAnesthetist}
                  onChange={(e) => setSchedAnesthetist(e.target.value)}
                  className="glass-input h-9 w-full px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Post-Op Recovery Bed / ICU
                </label>
                <select
                  value={schedPostOpBedId}
                  onChange={(e) => setSchedPostOpBedId(e.target.value)}
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  <option value="">None (Day-Care / Keep Current Bed)</option>
                  {data.postOpBeds.map((bed) => (
                    <option key={bed.id} value={bed.id}>
                      {bed.bedNumber} · {bed.wardLabel} (₹{bed.pricePerDay}/day)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  OT Room Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={schedOtFee}
                  onChange={(e) => setSchedOtFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Surgeon Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={schedSurgeonFee}
                  onChange={(e) => setSchedSurgeonFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Anesthetist Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={schedAnesFee}
                  onChange={(e) => setSchedAnesFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                OT Team / Equipment Notes
              </label>
              <input
                placeholder="Scrub nurse, laparoscopic tower, C-arm..."
                value={schedTeamNotes}
                onChange={(e) => setSchedTeamNotes(e.target.value)}
                className="glass-input h-9 w-full px-3 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="glass-btn-secondary h-9 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId !== null}
                className="glass-btn-solid h-9 px-5 text-xs"
              >
                {busyId ? "Checking Conflicts..." : "Confirm Schedule"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 2: Complete Surgery */}
      <Dialog
        open={completeTarget !== null}
        onOpenChange={(open) => !open && setCompleteTarget(null)}
      >
        <DialogContent className="max-w-lg rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl font-bold text-[#0F172A]">
              Complete Surgery — {completeTarget?.otNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#475569]">
              Completing locks the exact end timestamp, starts the OT room
              sterilization timer, moves the patient to any reserved Post-Op
              Bed/ICU, and syncs charges to Billing.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCompleteSubmit} className="mt-2 space-y-3 text-xs">
            {modalError && (
              <div className="rounded-xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3 py-2 font-bold text-[#881337]">
                {modalError}
              </div>
            )}
            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Operative Summary / Notes
              </label>
              <Textarea
                rows={3}
                placeholder="Procedure outcome, anesthesia recovery, post-op monitoring instructions..."
                value={operativeNotes}
                onChange={(e) => setOperativeNotes(e.target.value)}
                className="rounded-xl border-slate-300 bg-white text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Final OT Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={finalOtFee}
                  onChange={(e) => setFinalOtFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Surgeon Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={finalSurgeonFee}
                  onChange={(e) => setFinalSurgeonFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Anesthetist Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={finalAnesFee}
                  onChange={(e) => setFinalAnesFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCompleteTarget(null)}
                className="glass-btn-secondary h-9 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId !== null}
                className="glass-btn-solid h-9 px-5 text-xs"
              >
                {busyId ? "Completing..." : "Complete Surgery & Sync"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 3: Direct / Emergency Manual OT Booking */}
      <Dialog open={newBookingOpen} onOpenChange={setNewBookingOpen}>
        <DialogContent className="max-w-lg rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl font-bold text-[#0F172A]">
              Schedule OT Directly
            </DialogTitle>
            <DialogDescription className="text-xs text-[#475569]">
              Book an Operation Theater slot directly for emergency or planned
              surgeries with automatic room and surgeon conflict protection.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleDirectOtSubmit} className="mt-2 space-y-3 text-xs">
            {modalError && (
              <div className="rounded-xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3 py-2 font-bold text-[#881337]">
                {modalError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Patient *
                </label>
                <select
                  required
                  value={newPatientId}
                  onChange={(e) => setNewPatientId(e.target.value)}
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  <option value="">Select patient...</option>
                  {data.patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.phone ? `(${p.phone})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Lead Surgeon *
                </label>
                <select
                  required
                  value={newDoctorId}
                  onChange={(e) => setNewDoctorId(e.target.value)}
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  <option value="">Select surgeon...</option>
                  {data.doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.specialization})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Procedure Name *
              </label>
              <input
                required
                minLength={2}
                placeholder="e.g. Emergency C-Section, Cholecystectomy"
                value={newProcedure}
                onChange={(e) => setNewProcedure(e.target.value)}
                className="glass-input h-9 w-full px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  OT Room *
                </label>
                <select
                  required
                  value={newRoomId}
                  onChange={(e) => {
                    setNewRoomId(e.target.value);
                    const rm = data.rooms.find((r) => r.id === e.target.value);
                    if (rm) setNewOtFee(String(rm.baseRate));
                  }}
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  {data.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.roomNumber} ({r.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Urgency
                </label>
                <select
                  value={newUrgency}
                  onChange={(e) =>
                    setNewUrgency(e.target.value as "PLANNED" | "EMERGENCY")
                  }
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  <option value="PLANNED">Planned</option>
                  <option value="EMERGENCY">Emergency</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Mins *
                </label>
                <input
                  type="number"
                  min={15}
                  max={720}
                  step={15}
                  required
                  value={newDuration}
                  onChange={(e) => setNewDuration(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Start Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Post-Op Bed / ICU
                </label>
                <select
                  value={newPostOpBedId}
                  onChange={(e) => setNewPostOpBedId(e.target.value)}
                  className="glass-input h-9 w-full px-2 text-xs"
                >
                  <option value="">None (Day-Care / Keep Bed)</option>
                  {data.postOpBeds.map((bed) => (
                    <option key={bed.id} value={bed.id}>
                      {bed.bedNumber} · {bed.wardLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div className="col-span-2">
                <label className="mb-1 block font-bold text-[#334155]">
                  Anesthetist
                </label>
                <input
                  placeholder="Optional"
                  value={newAnesthetist}
                  onChange={(e) => setNewAnesthetist(e.target.value)}
                  className="glass-input h-9 w-full px-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  OT Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={newOtFee}
                  onChange={(e) => setNewOtFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Surgeon (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={newSurgeonFee}
                  onChange={(e) => setNewSurgeonFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Anesthetist Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={newAnesFee}
                  onChange={(e) => setNewAnesFee(e.target.value)}
                  className="glass-input h-9 w-full px-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Pre-Op Notes
                </label>
                <input
                  placeholder="Optional"
                  value={newPreOpNotes}
                  onChange={(e) => setNewPreOpNotes(e.target.value)}
                  className="glass-input h-9 w-full px-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewBookingOpen(false)}
                className="glass-btn-secondary h-9 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === "new-ot"}
                className="glass-btn-solid h-9 px-5 text-xs"
              >
                {busyId === "new-ot" ? "Scheduling..." : "Confirm OT Booking"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal 4: Edit OT Room Settings */}
      <Dialog
        open={editingRoom !== null}
        onOpenChange={(open) => !open && setEditingRoom(null)}
      >
        <DialogContent className="max-w-md rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl font-bold text-[#0F172A]">
              Configure {editingRoom?.roomNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#475569]">
              Update the room title, default OT charge, and automatic
              sterilization turnaround buffer.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editingRoom) return;
              const ok = await handleUpdateRoom(
                editingRoom.id,
                {
                  name: roomName,
                  baseRate: Math.max(0, Number(roomRate) || 0),
                  sterilizationMinutes: Math.max(
                    10,
                    Math.min(240, Number(roomSterilMins) || 30)
                  ),
                },
                `Saved configuration for ${editingRoom.roomNumber}.`
              );
              if (ok) setEditingRoom(null);
            }}
            className="mt-2 space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Room Name *
              </label>
              <input
                required
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="glass-input h-9 w-full px-3 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Default Rate (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={roomRate}
                  onChange={(e) => setRoomRate(e.target.value)}
                  className="glass-input h-9 w-full px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-[#334155]">
                  Sterilization (min)
                </label>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={roomSterilMins}
                  onChange={(e) => setRoomSterilMins(e.target.value)}
                  className="glass-input h-9 w-full px-3 font-mono text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="glass-btn-secondary h-9 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId !== null}
                className="glass-btn-solid h-9 px-5 text-xs"
              >
                Save Room
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
