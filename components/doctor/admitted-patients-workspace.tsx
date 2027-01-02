"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileUp,
  Loader2,
  Pill,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { ScheduleSurgeryDialog } from "@/components/ot/schedule-surgery-dialog";
import type { AdmittedPatientItem } from "@/lib/services/doctor-admitted";
import { formatWeightDisplay, hasAnyVitals } from "@/lib/vitals";

const TIMING_OPTIONS = [
  "In the morning",
  "In the evening",
  "In the night",
] as const;

type TimingOption = (typeof TIMING_OPTIONS)[number];

const MEAL_OPTIONS = ["After meal", "Before meal"] as const;
type MealOption = (typeof MEAL_OPTIONS)[number];

interface MedicineDraft {
  medicineName: string;
  dosage: string;
  timings: TimingOption[];
  days: number;
  quantity: string;
  mealTiming: MealOption;
}

const ACCEPTED_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const MAX_BYTES = 10 * 1024 * 1024;

function createEmptyMedicine(): MedicineDraft {
  return {
    medicineName: "",
    dosage: "",
    timings: ["In the morning", "In the night"],
    days: 3,
    quantity: "6",
    mealTiming: "After meal",
  };
}

function TimingMultiSelect({
  selected,
  disabled,
  onToggle,
}: {
  selected: TimingOption[];
  disabled?: boolean;
  onToggle: (option: TimingOption) => void;
}): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    function handleOutsideClick(event: MouseEvent): void {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const label =
    selected.length === 0 ? "Select timing..." : selected.join(", ");

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="glass-input flex h-10 w-full items-center justify-between gap-2 px-3 text-left text-xs disabled:opacity-60"
      >
        <span
          className={`truncate font-medium ${
            selected.length === 0 ? "text-[#64748B]" : "text-[#0F172A]"
          }`}
        >
          {label}
        </span>
        <ChevronDown
          className={`size-3.5 shrink-0 text-[#475569] transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && !disabled && (
        <div className="absolute right-0 left-0 z-30 mt-1.5 space-y-1 rounded-2xl border border-white/90 bg-white/95 p-2 shadow-xl shadow-[#00685F]/10 backdrop-blur-xl">
          {TIMING_OPTIONS.map((option) => {
            const isChecked = selected.includes(option);
            return (
              <label
                key={option}
                className={`flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-colors select-none ${
                  isChecked
                    ? "bg-[#E6F4F1] text-[#003732]"
                    : "text-[#475569] hover:bg-slate-100/80 hover:text-[#0F172A]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => onToggle(option)}
                  className="size-4 cursor-pointer rounded border-slate-300 accent-[#00685F]"
                />
                <span>{option}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function formatRxStatus(
  status: "PENDING_DISPENSE" | "PARTIALLY_DISPENSED" | "DISPENSED"
): { label: string; className: string } {
  if (status === "DISPENSED") {
    return {
      label: "Dispensed",
      className: "border-[#1E7A56]/35 bg-[#E8F8F0] text-[#135D41]",
    };
  }
  if (status === "PARTIALLY_DISPENSED") {
    return {
      label: "Partially Dispensed",
      className: "border-amber-400/60 bg-amber-50 text-amber-900",
    };
  }
  return {
    label: "Sent to Pharmacy",
    className: "border-[#C7DAFA] bg-[#DFE9FC] text-[#1D4ED8]",
  };
}

function AdmittedPatientCard({
  item,
  hasIcu,
  hasOt,
  onPrescriptionIssued,
}: {
  item: AdmittedPatientItem;
  hasIcu: boolean;
  hasOt: boolean;
  onPrescriptionIssued: (message: string) => Promise<void>;
}): React.JSX.Element {
  const [composerOpen, setComposerOpen] = React.useState(false);
  const [otDialogOpen, setOtDialogOpen] = React.useState(false);
  const [diagnosis, setDiagnosis] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [medicines, setMedicines] = React.useState<MedicineDraft[]>(() => [
    createEmptyMedicine(),
  ]);
  const [rxFile, setRxFile] = React.useState<File | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = React.useState<string | null>(null);

  const initial = item.patient.name.trim().charAt(0).toUpperCase() || "P";
  const hasAllergyAlert =
    Boolean(item.patient.allergies) &&
    item.patient.allergies!.toLowerCase() !== "none reported" &&
    item.patient.allergies!.toLowerCase() !== "none";
  const isWalkInEmail = item.patient.email.endsWith("@walkin.mediweb.local");

  function addMedicineRow(): void {
    setMedicines((prev) => [...prev, createEmptyMedicine()]);
  }

  function updateMedicineField<K extends keyof MedicineDraft>(
    index: number,
    field: K,
    value: MedicineDraft[K]
  ): void {
    setMedicines((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  }

  function toggleMedicineTiming(index: number, option: TimingOption): void {
    setMedicines((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const exists = row.timings.includes(option);
        const nextTimings = exists
          ? row.timings.filter((t) => t !== option)
          : TIMING_OPTIONS.filter(
              (t) => t === option || row.timings.includes(t)
            );
        return { ...row, timings: nextTimings };
      })
    );
  }

  function stepMedicineDays(index: number, delta: number): void {
    setMedicines((prev) =>
      prev.map((row, idx) =>
        idx === index
          ? { ...row, days: Math.max(1, Math.min(365, row.days + delta)) }
          : row
      )
    );
  }

  function removeMedicine(index: number): void {
    if (medicines.length <= 1) return;
    setMedicines((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>): void {
    const selected = event.target.files?.[0];
    if (!selected) return;
    if (!ACCEPTED_MIMES.has(selected.type)) {
      setError("Prescription scan must be a PDF, JPEG, PNG, or WebP file.");
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError("Prescription scan must be 10 MB or smaller.");
      return;
    }
    setError(null);
    setRxFile(selected);
  }

  async function handleSubmitPrescription(
    event: React.FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault();
    setError(null);
    setLocalSuccess(null);

    const trimmedDiagnosis = diagnosis.trim();
    if (trimmedDiagnosis.length < 3) {
      setError(
        "Enter a Diagnosis / Clinical Impression (at least 3 characters)."
      );
      return;
    }

    const activeRows = medicines.filter(
      (m) => m.medicineName.trim().length > 0 || m.dosage.trim().length > 0
    );
    if (activeRows.length === 0) {
      setError("Add at least one medicine (name & dosage).");
      return;
    }

    for (let i = 0; i < activeRows.length; i += 1) {
      const med = activeRows[i];
      const rowNum = i + 1;
      if (med.medicineName.trim().length < 2) {
        setError(`Medicine #${rowNum}: Enter a medicine name (min 2 chars).`);
        return;
      }
      if (med.dosage.trim().length < 1) {
        setError(`Medicine #${rowNum}: Enter a dosage (e.g. 500mg).`);
        return;
      }
      if (med.timings.length === 0) {
        setError(
          `Medicine #${rowNum}: Tick at least one timing (morning, evening, or night).`
        );
        return;
      }
      if (!Number.isInteger(med.days) || med.days < 1 || med.days > 365) {
        setError(`Medicine #${rowNum}: Days must be between 1 and 365.`);
        return;
      }
      const qty = Number(med.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 1000) {
        setError(`Medicine #${rowNum}: Quantity must be between 1 and 1000.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        patientId: item.patient.id,
        diagnosis: trimmedDiagnosis,
        notes: notes.trim(),
        items: activeRows.map((m) => ({
          medicineName: m.medicineName.trim(),
          dosage: m.dosage.trim(),
          frequency: m.timings.join(", "),
          duration: `${m.days} ${m.days === 1 ? "day" : "days"}`,
          quantity: Number(m.quantity),
          instructions: m.mealTiming,
        })),
      };

      let res: Response;
      if (rxFile) {
        const formData = new FormData();
        formData.set("payload", JSON.stringify(payload));
        formData.set("file", rxFile);
        res = await fetch("/api/doctor/prescriptions", {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch("/api/doctor/prescriptions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Unable to send prescription to pharmacy.");
        return;
      }

      // Reset form cleanly so the doctor can write another prescription anytime
      setDiagnosis("");
      setNotes("");
      setMedicines([createEmptyMedicine()]);
      setRxFile(null);
      setComposerOpen(false);
      const msg = `Prescription (${activeRows.length} medicine${activeRows.length === 1 ? "" : "s"}) sent to Pharmacy & ${item.patient.name} (Bed ${item.bed.bedNumber}).`;
      setLocalSuccess(msg);
      await onPrescriptionIssued(msg);
    } catch {
      setError("Network error while sending prescription.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article className="space-y-3.5 py-5 first:pt-1">
      {/* Row 1: EMR Identity Header + Bed Badge + Write Prescription & History Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#ECC754] font-sans text-xl font-extrabold text-white shadow-sm">
            {initial}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#334155] uppercase">
                ({item.bookingNumber})
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#00685F]/40 bg-[#E6F4F1] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#003732] uppercase">
                <BedDouble className="size-3 text-[#00685F]" />
                {item.bed.bedNumber} · {item.bed.wardTypeLabel}
              </span>
              {(item.patient.gender || item.patient.age !== null) && (
                <span className="rounded-full border border-slate-300/90 bg-white/85 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#334155] uppercase">
                  {[
                    item.patient.gender,
                    item.patient.age !== null ? `(${item.patient.age}Y)` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1E7A56]/35 bg-[#E8F8F0]/90 px-2.5 py-0.5 text-[11px] font-bold text-[#135D41] uppercase">
                <span className="size-1.5 animate-pulse rounded-full bg-[#10B981]" />
                Admitted
              </span>
              {hasIcu &&
                (item.bed.wardType === "ICU" ||
                  item.bookingType === "EMERGENCY") && (
                  <span className="rounded-full border border-[#E11D48]/35 bg-[#FFE4E6] px-2.5 py-0.5 text-[11px] font-bold text-[#881337] uppercase">
                    ICU{item.priority ? ` · ${item.priority}` : ""}
                  </span>
                )}
              {hasAllergyAlert && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F3B8C8] bg-[#FCEBF0] px-2.5 py-0.5 text-[11px] font-bold text-[#9F1239] uppercase">
                  <AlertTriangle className="size-3 shrink-0" />
                  Allergy: {item.patient.allergies}
                </span>
              )}
            </div>

            <Link
              href={`/doctor/patients/${item.patient.id}`}
              className="block truncate font-sans text-xl leading-tight font-extrabold tracking-tight text-[#1E293B] uppercase transition-colors hover:text-[#00685F] sm:text-2xl"
            >
              {item.patient.name}
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setComposerOpen((v) => !v);
              setError(null);
            }}
            className="glass-btn-solid h-9 px-4 text-xs"
          >
            {composerOpen ? (
              <>
                <X className="size-3.5" />
                Close Form
              </>
            ) : (
              <>
                <Pill className="size-3.5" />
                Write New Prescription
              </>
            )}
          </button>
          {hasOt && (
            <button
              type="button"
              onClick={() => setOtDialogOpen(true)}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#7C3AED]/35 bg-[#F3E8FF] px-3.5 text-xs font-bold text-[#6D28D9] transition-colors hover:bg-[#E9D5FF]"
            >
              <Activity className="size-3.5" />
              Schedule Surgery (OT)
            </button>
          )}
          <Link
            href={`/doctor/patients/${item.patient.id}`}
            className="inline-flex shrink-0 items-center justify-center rounded-full border border-[#C7DAFA] bg-[#DFE9FC] px-3.5 py-2 text-xs font-bold text-[#1D4ED8] transition-colors hover:bg-[#D0E0FC]"
          >
            Patient History
          </Link>
        </div>
      </div>

      {/* Row 2: Soft Mint-Green Vital Signs Strip */}
      {hasAnyVitals(item.vitals) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#A7DFC6] bg-[#E8F8F0]/90 px-4 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-[#1E293B] uppercase">
            <Activity className="size-3.5 text-[#1E7A56]" />
            VITAL SIGNS:
          </span>
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#475569] uppercase">
              BP
            </span>
            <span className="rounded-md border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
              {item.vitals.bp ? `${item.vitals.bp} MMHG` : "—"}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#475569] uppercase">
              PULSE
            </span>
            <span className="rounded-md border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
              {item.vitals.pulse !== null ? `${item.vitals.pulse} BPM` : "—"}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#475569] uppercase">
              WEIGHT
            </span>
            <span className="rounded-md border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
              {formatWeightDisplay(item.vitals.weightKg)}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-[#475569] uppercase">
              SUGAR
            </span>
            <span className="rounded-md border border-[#1E7A56]/60 bg-white/90 px-2.5 py-0.5 font-mono text-xs font-bold text-[#135D41]">
              {item.vitals.sugar !== null ? `${item.vitals.sugar} mg/dL` : "—"}
            </span>
          </div>
        </div>
      )}

      {/* Row 3: Slim Clinical Metadata Bar */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-slate-200/80 bg-white/70 px-4 py-2 text-xs backdrop-blur-sm">
        <div className="inline-flex items-center gap-1.5">
          <span className="font-bold text-[#64748B] uppercase">PHONE:</span>
          <span className="font-mono font-bold text-[#0F172A]">
            {item.patient.phone || "Not provided"}
          </span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <span className="font-bold text-[#64748B] uppercase">ADMITTED:</span>
          <span className="font-mono font-bold text-[#0F172A]">
            {new Date(item.admissionDate).toLocaleDateString("en-IN", {
              dateStyle: "medium",
            })}
          </span>
        </div>
        {item.expectedDischargeDate && (
          <div className="inline-flex items-center gap-1.5">
            <span className="font-bold text-[#64748B] uppercase">
              EXP. DISCHARGE:
            </span>
            <span className="font-mono font-bold text-[#0F172A]">
              {new Date(item.expectedDischargeDate).toLocaleDateString(
                "en-IN",
                { dateStyle: "medium" }
              )}
            </span>
          </div>
        )}
        <div className="inline-flex items-center gap-1.5">
          <span className="font-bold text-[#64748B] uppercase">BLOOD:</span>
          <span className="font-mono font-bold text-[#0F172A]">
            {item.patient.bloodGroup || "Not recorded"}
          </span>
        </div>
        {!isWalkInEmail && (
          <div className="inline-flex items-center gap-1.5">
            <span className="font-bold text-[#64748B] uppercase">EMAIL:</span>
            <span className="font-mono font-semibold text-[#334155]">
              {item.patient.email}
            </span>
          </div>
        )}
      </div>

      {/* Row 4: Soft Blush-Pink Admission Reason Strip */}
      <div className="flex flex-wrap items-baseline gap-2 rounded-xl border border-[#F3B8C8] bg-[#FCEBF0]/90 px-4 py-2.5">
        <span className="text-[11px] font-extrabold tracking-wider text-[#334155] uppercase">
          ADMISSION REASON:
        </span>
        <span className="text-sm font-bold text-[#1E293B]">{item.reason}</span>
      </div>

      {localSuccess && (
        <div className="flex items-start gap-2 rounded-2xl border border-[#00685F]/35 bg-[#E6F4F1]/90 px-4 py-2.5 text-xs font-bold text-[#003732]">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[#00685F]" />
          <span>{localSuccess}</span>
        </div>
      )}

      {/* Expandable Multi-Prescription Form for this Admitted Patient */}
      {composerOpen && (
        <form
          onSubmit={handleSubmitPrescription}
          className="glass-card space-y-4 border-[#00685F]/30 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-3">
            <div>
              <h4 className="flex items-center gap-2 text-base font-extrabold text-[#0F172A]">
                <Pill className="size-4 text-[#00685F]" />
                New Inpatient Prescription for {item.patient.name}
              </h4>
              <p className="text-xs text-[#475569]">
                Bed {item.bed.bedNumber} ({item.bed.wardTypeLabel}) · Dispatches
                live to Hospital Pharmacy &amp; Patient Portal. Add as many
                prescriptions as needed during admission.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-[#E11D48]/35 bg-[#FFE4E6]/85 px-4 py-2.5 text-xs font-bold text-[#881337]"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0 text-[#E11D48]" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-[#0F172A]">
                Diagnosis / Round Note *
              </span>
              <input
                required
                disabled={submitting}
                placeholder="e.g. Day 2 Inpatient Round — IV Antibiotic & Fever Control"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                className="glass-input h-10 px-3.5 text-xs sm:text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-bold text-[#0F172A]">
                Nursing / Ward Instructions (Optional)
              </span>
              <input
                disabled={submitting}
                placeholder="e.g. Monitor BP every 4 hours, hydrate well..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="glass-input h-10 px-3.5 text-xs sm:text-sm"
              />
            </label>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0F172A]">
                Medicines ({medicines.length})
              </span>
              <button
                type="button"
                disabled={submitting}
                onClick={addMedicineRow}
                className="glass-btn-secondary h-8 px-3.5 text-xs"
              >
                <Plus className="size-3.5" />
                Add Medicine
              </button>
            </div>

            {medicines.map((med, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-2xl border border-white/80 bg-white/55 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold text-[#003732] uppercase">
                    Medicine #{idx + 1}
                  </span>
                  {medicines.length > 1 && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => removeMedicine(idx)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#881337] hover:underline"
                    >
                      <Trash2 className="size-3.5" />
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="space-y-1 sm:col-span-5">
                    <label className="text-[11px] font-bold text-[#475569]">
                      Medicine Name *
                    </label>
                    <input
                      disabled={submitting}
                      placeholder="e.g. Paracetamol 650mg"
                      value={med.medicineName}
                      onChange={(e) =>
                        updateMedicineField(idx, "medicineName", e.target.value)
                      }
                      className="glass-input h-10 w-full px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[11px] font-bold text-[#475569]">
                      Dosage *
                    </label>
                    <input
                      disabled={submitting}
                      placeholder="e.g. 1 tab / 500mg"
                      value={med.dosage}
                      onChange={(e) =>
                        updateMedicineField(idx, "dosage", e.target.value)
                      }
                      className="glass-input h-10 w-full px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-4">
                    <label className="text-[11px] font-bold text-[#475569]">
                      When to Take *
                    </label>
                    <TimingMultiSelect
                      selected={med.timings}
                      disabled={submitting}
                      onToggle={(opt) => toggleMedicineTiming(idx, opt)}
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-4">
                    <label className="text-[11px] font-bold text-[#475569]">
                      Duration (Days) *
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Decrease days"
                        onClick={() => stepMedicineDays(idx, -1)}
                        disabled={med.days <= 1 || submitting}
                        className="glass-btn-secondary size-10 shrink-0 rounded-xl p-0 disabled:opacity-50"
                      >
                        <ChevronDown className="size-4" />
                      </button>
                      <div className="relative flex-1">
                        <input
                          type="number"
                          disabled={submitting}
                          min={1}
                          max={365}
                          value={med.days}
                          onChange={(e) =>
                            updateMedicineField(
                              idx,
                              "days",
                              Math.max(
                                1,
                                Math.min(365, Number(e.target.value) || 1)
                              )
                            )
                          }
                          className="glass-input h-10 w-full pr-12 pl-3 text-center font-mono text-xs"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-[#475569]">
                          {med.days === 1 ? "day" : "days"}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label="Increase days"
                        onClick={() => stepMedicineDays(idx, 1)}
                        disabled={med.days >= 365 || submitting}
                        className="glass-btn-secondary size-10 shrink-0 rounded-xl p-0 disabled:opacity-50"
                      >
                        <ChevronUp className="size-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[11px] font-bold text-[#475569]">
                      Quantity *
                    </label>
                    <input
                      type="number"
                      disabled={submitting}
                      min={1}
                      max={1000}
                      value={med.quantity}
                      onChange={(e) =>
                        updateMedicineField(idx, "quantity", e.target.value)
                      }
                      className="glass-input h-10 w-full px-3 font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-5">
                    <label className="text-[11px] font-bold text-[#475569]">
                      Meal Timing
                    </label>
                    <select
                      disabled={submitting}
                      value={med.mealTiming}
                      onChange={(e) =>
                        updateMedicineField(
                          idx,
                          "mealTiming",
                          e.target.value as MealOption
                        )
                      }
                      className="glass-input h-10 w-full px-3 text-xs"
                    >
                      {MEAL_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {rxFile ? (
              <div className="inline-flex items-center gap-3 rounded-full border border-[#00685F]/35 bg-[#E6F4F1]/80 px-4 py-2 text-xs">
                <span className="max-w-[220px] truncate font-bold text-[#003732]">
                  {rxFile.name} ({(rxFile.size / 1024).toFixed(1)} KB)
                </span>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setRxFile(null)}
                  className="font-bold text-[#881337] hover:underline"
                >
                  Remove
                </button>
              </div>
            ) : (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-dashed border-[#00685F]/40 bg-white/50 px-4 py-2 text-xs font-bold text-[#475569] transition-colors hover:bg-white/80 hover:text-[#0F172A]">
                <FileUp className="size-3.5 text-[#00685F]" />
                <span>Attach Optional Scan (PDF/Image)</span>
                <input
                  type="file"
                  disabled={submitting}
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="glass-btn-solid h-10 px-6 text-xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Sending Prescription...
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  Send Prescription to Pharmacy
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Existing Prescriptions Issued During This Admission */}
      <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white/60 p-4 backdrop-blur-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-[#0F172A] uppercase">
            <Pill className="size-3.5 text-[#00685F]" />
            Prescriptions During Admission ({item.prescriptions.length})
          </span>
          {!composerOpen && (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#00685F] hover:underline"
            >
              <Plus className="size-3.5" />
              Add Another Prescription
            </button>
          )}
        </div>

        {item.prescriptions.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            No prescriptions written during this admission yet. Click{" "}
            <strong className="text-[#0F172A]">Write New Prescription</strong>{" "}
            above to prescribe medicines to the pharmacy.
          </p>
        ) : (
          <div className="space-y-2.5">
            {item.prescriptions.map((rx, rxIdx) => {
              const badge = formatRxStatus(rx.status);
              return (
                <div
                  key={rx.id}
                  className="space-y-2 rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#0F172A]">
                        Rx #{item.prescriptions.length - rxIdx}: {rx.diagnosis}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        By {rx.prescribedByName} ·{" "}
                        {new Date(rx.createdAt).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {rx.fileUrl && (
                        <a
                          href={rx.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-2.5 py-0.5 text-[10px] font-bold text-[#003732]"
                        >
                          Scan
                          <ExternalLink className="size-2.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  {rx.notes && (
                    <p className="text-[11px] text-[#475569]">
                      Note: {rx.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5 border-t border-slate-200/70 pt-2">
                    {rx.items.map((med) => (
                      <span
                        key={med.id}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${
                          med.isOutOfStock
                            ? "border-[#E11D48]/35 bg-[#FFE4E6]/75 text-[#881337]"
                            : med.isDispensed
                              ? "border-[#1E7A56]/30 bg-[#E8F8F0]/80 text-[#135D41]"
                              : "border-slate-200 bg-slate-50 text-[#0F172A]"
                        }`}
                      >
                        <strong>{med.medicineName}</strong>
                        <span className="text-[#475569]">
                          {med.dosage} · {med.frequency} · {med.duration} · Qty{" "}
                          {med.quantity}
                          {med.instructions ? ` · ${med.instructions}` : ""}
                        </span>
                        {med.isOutOfStock && (
                          <span className="font-bold uppercase">
                            (Out of Stock)
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {hasOt && (
        <ScheduleSurgeryDialog
          open={otDialogOpen}
          onOpenChange={setOtDialogOpen}
          patientId={item.patient.id}
          patientName={item.patient.name}
          sourceBedBookingId={item.bookingId}
          defaultProcedure={item.reason}
          onSubmitted={async (msg) => {
            setLocalSuccess(msg);
            await onPrescriptionIssued(msg);
          }}
        />
      )}
    </article>
  );
}

export interface AdmittedPatientsWorkspaceProps {
  admittedPatients: AdmittedPatientItem[];
  hasIcu?: boolean;
  hasOt?: boolean;
  onPrescriptionIssued: (message: string) => Promise<void>;
}

export function AdmittedPatientsWorkspace({
  admittedPatients,
  hasIcu = false,
  hasOt = false,
  onPrescriptionIssued,
}: AdmittedPatientsWorkspaceProps): React.JSX.Element {
  const [query, setQuery] = React.useState("");

  const filtered = admittedPatients.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      item.patient.name,
      item.patient.phone ?? "",
      item.bookingNumber,
      item.bed.bedNumber,
      item.bed.wardTypeLabel,
      item.bed.wardLabel,
      item.reason,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-4 z-10 size-5 text-[#475569]" />
        <input
          type="search"
          placeholder="Search admitted patient name, bed number, ward, phone, or reason..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-12 w-full rounded-full border border-white/95 bg-white/85 pr-10 pl-12 text-sm font-medium text-[#0F172A] shadow-md shadow-[#00685F]/8 backdrop-blur-xl placeholder:text-[#64748B] transition-all focus:border-[#00685F]/60 focus:bg-white focus:ring-2 focus:ring-[#00685F]/20 focus:outline-none sm:h-[52px] sm:text-base"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute right-3.5 z-10 flex size-6 items-center justify-center rounded-full bg-slate-200/80 text-[#475569] transition-colors hover:bg-slate-300/80 hover:text-[#0F172A]"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="glass-card flex flex-col items-center gap-2.5 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full border border-white/80 bg-white/50 text-[#475569]">
            <BedDouble className="size-5" />
          </div>
          <p className="text-base font-bold text-[#0F172A]">
            {query.trim()
              ? "No Matching Admitted Patients"
              : "No Admitted Patients Right Now"}
          </p>
          <p className="max-w-md text-sm text-[#475569]">
            {query.trim()
              ? "Try clearing or adjusting your search query."
              : "Click \"Admit the Patient\" during a consultation and once the Receptionist allots a bed, the admitted patient will appear here so you can write multiple prescriptions throughout their stay."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-300/50">
          {filtered.map((item) => (
            <AdmittedPatientCard
              key={item.bookingId}
              item={item}
              hasIcu={hasIcu}
              hasOt={hasOt}
              onPrescriptionIssued={onPrescriptionIssued}
            />
          ))}
        </div>
      )}
    </div>
  );
}
