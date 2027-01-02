"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  Loader2,
  Lock,
  Plus,
  Save,
} from "lucide-react";
import type {
  HospitalBedRow,
  HospitalWardSummary,
} from "@/lib/services/hospital-dashboard";
import type { BedType } from "@/lib/generated/prisma/client";

interface BedsManagerProps {
  initialHasIcu: boolean;
  initialWards: HospitalWardSummary[];
  initialBeds: HospitalBedRow[];
}

const ALL_WARD_OPTIONS: ReadonlyArray<{ value: BedType; label: string }> = [
  { value: "GENERAL", label: "General Ward" },
  { value: "SEMI_PRIVATE", label: "Semi-Private Ward" },
  { value: "PRIVATE", label: "Private Room" },
  { value: "EMERGENCY", label: "Emergency Ward" },
  { value: "ICU", label: "ICU Ward" },
];

export function HospitalBedsManager({
  initialHasIcu,
  initialWards,
  initialBeds,
}: BedsManagerProps): React.JSX.Element {
  const [hasIcu] = React.useState(initialHasIcu);
  const [wards, setWards] = React.useState(initialWards);
  const [beds, setBeds] = React.useState(initialBeds);

  const wardOptions = ALL_WARD_OPTIONS.filter((w) => hasIcu || w.value !== "ICU");

  const [newWardType, setNewWardType] = React.useState<BedType>("GENERAL");
  const [newWardLabel, setNewWardLabel] = React.useState("General Ward");
  const [newBedNumber, setNewBedNumber] = React.useState("");
  const [newPrice, setNewPrice] = React.useState("1500");

  const [wardPriceEdits, setWardPriceEdits] = React.useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(initialWards.map((w) => [w.wardType, String(w.pricePerDay)]))
  );

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  async function refreshBeds(): Promise<void> {
    const res = await fetch("/api/hospital/beds", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      wards: HospitalWardSummary[];
      beds: HospitalBedRow[];
    };
    setWards(json.wards);
    setBeds(json.beds);
    setWardPriceEdits(
      Object.fromEntries(json.wards.map((w) => [w.wardType, String(w.pricePerDay)]))
    );
  }

  async function handleAddBed(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/hospital/beds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wardType: newWardType,
          wardLabel: newWardLabel.trim() || undefined,
          bedNumber: newBedNumber.trim().toUpperCase(),
          pricePerDay: Number(newPrice) || 0,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to add bed.");
        return;
      }
      setNewBedNumber("");
      await refreshBeds();
      setSuccessMsg("Bed added and synced to hospital availability.");
    } catch {
      setError("Network error while adding bed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveWardPrice(wardType: BedType): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const pricePerDay = Number(wardPriceEdits[wardType] ?? 0);
      const res = await fetch("/api/hospital/beds", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wardType, pricePerDay }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to update ward price.");
        return;
      }
      await refreshBeds();
      setSuccessMsg(`Updated daily price for ${wardType.replace("_", " ")} ward.`);
    } catch {
      setError("Network error while saving ward price.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMaintenance(bed: HospitalBedRow): Promise<void> {
    if (bed.status === "OCCUPIED") return;
    setError(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const nextStatus =
        bed.status === "MAINTENANCE" ? "AVAILABLE" : "MAINTENANCE";
      const res = await fetch("/api/hospital/beds", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bed.id, status: nextStatus }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to update bed status.");
        return;
      }
      await refreshBeds();
      setSuccessMsg(`Bed ${bed.bedNumber} marked ${nextStatus}.`);
    } catch {
      setError("Network error while updating bed status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
            <BedDouble className="size-3.5 text-[#00685F]" />
            WARDS &amp; BEDS CONFIGURATION
          </div>
          <h1 className="editorial-heading mt-1.5">Hospital Beds</h1>
          <p className="text-sm text-[#475569]">
            Add new beds, adjust ward daily rates, and manage maintenance status.
          </p>
        </div>

        {!hasIcu && (
          <Link
            href="/hospital/plan"
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900"
          >
            <Lock className="size-3.5" />
            ICU Ward Locked — Unlock in My Plan
          </Link>
        )}
      </header>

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

      {/* Ward Pricing Summary */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {wards.map((ward) => (
          <div key={ward.wardType} className="glass-card space-y-3 p-5">
            <div>
              <p className="text-xs font-bold text-[#0F172A]">{ward.wardLabel}</p>
              <p className="font-mono text-[11px] text-[#475569]">
                {ward.availableCount} free · {ward.occupiedCount} occupied ·{" "}
                {ward.totalCount} total
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={wardPriceEdits[ward.wardType] ?? String(ward.pricePerDay)}
                onChange={(e) =>
                  setWardPriceEdits((prev) => ({
                    ...prev,
                    [ward.wardType]: e.target.value,
                  }))
                }
                className="glass-input h-9 w-full px-3 font-mono text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveWardPrice(ward.wardType)}
                className="glass-btn-secondary inline-flex h-9 shrink-0 items-center gap-1 px-3 text-[11px]"
              >
                <Save className="size-3" />
                Save
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Add Bed Form */}
      <section className="glass-card p-6">
        <h2 className="font-heading text-xl font-bold text-[#0F172A]">
          Add New Bed
        </h2>
        <form
          onSubmit={(e) => void handleAddBed(e)}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5"
        >
          <select
            value={newWardType}
            onChange={(e) => {
              const next = e.target.value as BedType;
              setNewWardType(next);
              const label =
                wardOptions.find((w) => w.value === next)?.label ?? next;
              setNewWardLabel(label);
            }}
            className="glass-input h-10 px-3 text-xs font-bold"
          >
            {wardOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            placeholder="Ward label"
            value={newWardLabel}
            onChange={(e) => setNewWardLabel(e.target.value)}
            className="glass-input h-10 px-3 text-xs"
          />
          <input
            required
            placeholder="Bed No. (e.g. G-111)"
            value={newBedNumber}
            onChange={(e) => setNewBedNumber(e.target.value.toUpperCase())}
            className="glass-input h-10 px-3 font-mono text-xs uppercase"
          />
          <input
            required
            type="number"
            min={0}
            placeholder="Price / day (₹)"
            value={newPrice}
            onChange={(e) => setNewPrice(e.target.value)}
            className="glass-input h-10 px-3 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="glass-btn-solid h-10 px-4 text-xs"
          >
            {busy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Plus className="size-3.5" />
            )}
            Add Bed
          </button>
        </form>
      </section>

      {/* Beds Table */}
      <section className="glass-card p-6">
        <h2 className="mb-3 font-heading text-xl font-bold text-[#0F172A]">
          All Beds ({beds.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-[11px] font-bold text-[#475569] uppercase">
                <th className="py-2 pr-3">Bed No.</th>
                <th className="py-2 pr-3">Ward</th>
                <th className="py-2 pr-3">Price / Day</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50">
              {beds.map((bed) => (
                <tr key={bed.id}>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#0F172A]">
                    {bed.bedNumber}
                  </td>
                  <td className="py-2.5 pr-3 text-[#334155]">{bed.wardLabel}</td>
                  <td className="py-2.5 pr-3 font-mono font-bold text-[#003732]">
                    ₹{bed.pricePerDay.toLocaleString("en-IN")}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                        bed.status === "AVAILABLE"
                          ? "bg-[#E6F4F1] text-[#003732]"
                          : bed.status === "OCCUPIED"
                            ? "bg-[#FFE4E6] text-[#881337]"
                            : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {bed.status}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    {bed.status === "OCCUPIED" ? (
                      <span className="font-mono text-[10px] text-[#94A3B8]">
                        In use
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleMaintenance(bed)}
                        className="glass-btn-secondary h-8 px-3 text-[11px]"
                      >
                        {bed.status === "MAINTENANCE"
                          ? "Mark Available"
                          : "Set Maintenance"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
