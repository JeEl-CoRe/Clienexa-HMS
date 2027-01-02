"use client";

import * as React from "react";
import { Activity, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

interface ScheduleSurgeryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: string;
  patientName: string;
  appointmentId?: string;
  sourceBedBookingId?: string;
  defaultProcedure?: string;
  onSubmitted: (message: string) => Promise<void>;
}

export function ScheduleSurgeryDialog({
  open,
  onOpenChange,
  patientId,
  patientName,
  appointmentId,
  sourceBedBookingId,
  defaultProcedure = "",
  onSubmitted,
}: ScheduleSurgeryDialogProps): React.JSX.Element {
  const [procedureName, setProcedureName] = React.useState(defaultProcedure);
  const [urgency, setUrgency] = React.useState<"PLANNED" | "EMERGENCY">(
    "PLANNED"
  );
  const [estimatedMinutes, setEstimatedMinutes] = React.useState("60");
  const [preferredStart, setPreferredStart] = React.useState("");
  const [surgeonFee, setSurgeonFee] = React.useState("0");
  const [anesthetistFee, setAnesthetistFee] = React.useState("0");
  const [preOpNotes, setPreOpNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleDialogOpenChange(nextOpen: boolean): void {
    if (nextOpen) {
      setError(null);
      if (defaultProcedure && !procedureName) {
        setProcedureName(defaultProcedure);
      }
    }
    onOpenChange(nextOpen);
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/doctor/ot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          procedureName,
          urgency,
          estimatedMinutes: Number(estimatedMinutes) || 60,
          preferredStart: preferredStart
            ? new Date(preferredStart).toISOString()
            : "",
          surgeonFee: Math.max(0, Number(surgeonFee) || 0),
          anesthetistFee: Math.max(0, Number(anesthetistFee) || 0),
          preOpNotes,
          appointmentId: appointmentId || "",
          sourceBedBookingId: sourceBedBookingId || "",
        }),
      });
      const data = (await res.json()) as {
        booking?: { otNumber: string; procedureName: string };
        error?: string;
      };
      if (!res.ok || !data.booking) {
        setError(data.error ?? "Unable to submit OT surgery order.");
        return;
      }

      setProcedureName("");
      setPreOpNotes("");
      setPreferredStart("");
      onOpenChange(false);
      await onSubmitted(
        `Surgery order ${data.booking.otNumber} (${data.booking.procedureName}) for ${patientName} sent to Receptionist Operation Theater Queue.`
      );
    } catch {
      setError("Network error while submitting OT surgery request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-lg rounded-3xl border border-white/85 bg-white/95 p-6 shadow-2xl backdrop-blur-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-heading text-xl font-bold text-[#0F172A]">
            <Activity className="size-5 text-[#00685F]" />
            Schedule Surgery (OT)
          </DialogTitle>
          <DialogDescription className="text-xs text-[#475569]">
            Order an Operation Theater slot for <strong>{patientName}</strong>.
            Receptionist will assign a conflict-free OT room, pre-op checklist,
            and post-op bed/ICU.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-2 space-y-3.5 text-xs">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-3 py-2 font-bold text-[#881337]">
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block font-bold text-[#334155]">
              Surgery / Procedure Name *
            </label>
            <input
              required
              minLength={2}
              maxLength={160}
              placeholder="e.g. Laparoscopic Appendectomy, Knee Arthroscopy"
              value={procedureName}
              onChange={(e) => setProcedureName(e.target.value)}
              className="glass-input h-10 w-full px-3 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Urgency *
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["PLANNED", "EMERGENCY"] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setUrgency(level)}
                    className={`h-9 rounded-xl border font-bold transition-colors ${
                      urgency === level
                        ? level === "EMERGENCY"
                          ? "border-[#E11D48] bg-[#E11D48] text-white"
                          : "border-[#00685F] bg-[#00685F] text-white"
                        : "border-slate-300 bg-white text-[#475569] hover:bg-slate-50"
                    }`}
                  >
                    {level === "EMERGENCY" ? "Emergency" : "Planned"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Est. Duration (minutes) *
              </label>
              <input
                type="number"
                min={15}
                max={720}
                step={15}
                required
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                className="glass-input h-9 w-full px-3 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold text-[#334155]">
              Preferred Date &amp; Time (optional)
            </label>
            <input
              type="datetime-local"
              value={preferredStart}
              onChange={(e) => setPreferredStart(e.target.value)}
              className="glass-input h-9 w-full px-3 font-mono text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Surgeon Fee (₹, optional)
              </label>
              <input
                type="number"
                min={0}
                max={5000000}
                value={surgeonFee}
                onChange={(e) => setSurgeonFee(e.target.value)}
                className="glass-input h-9 w-full px-3 font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-[#334155]">
                Anesthetist Fee (₹, optional)
              </label>
              <input
                type="number"
                min={0}
                max={5000000}
                value={anesthetistFee}
                onChange={(e) => setAnesthetistFee(e.target.value)}
                className="glass-input h-9 w-full px-3 font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold text-[#334155]">
              Pre-Op Instructions &amp; Notes (optional)
            </label>
            <Textarea
              rows={3}
              placeholder="Fasting NPO instructions, blood crossmatch, anesthesia/ICU requirement..."
              value={preOpNotes}
              onChange={(e) => setPreOpNotes(e.target.value)}
              className="rounded-xl border-slate-300 bg-white/90 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="glass-btn-secondary h-10 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="glass-btn-solid h-10 px-5 text-xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Sending to OT...
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-3.5" />
                  Submit OT Request
                </>
              )}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
