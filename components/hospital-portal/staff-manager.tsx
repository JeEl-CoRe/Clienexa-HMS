"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { StaffRoleSelect } from "@/components/shared/staff-role-select";
import type {
  HospitalInviteCodeView,
  HospitalStaffMember,
} from "@/lib/services/hospital-dashboard";

interface StaffManagerProps {
  initialStaff: HospitalStaffMember[];
  initialCodes: HospitalInviteCodeView[];
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function HospitalStaffManager({
  initialStaff,
  initialCodes,
}: StaffManagerProps): React.JSX.Element {
  const [staff, setStaff] = React.useState(initialStaff);
  const [codes, setCodes] = React.useState(initialCodes);
  const [role, setRole] = React.useState<
    "DOCTOR" | "RECEPTIONIST" | "PHARMACY"
  >("DOCTOR");
  const [generating, setGenerating] = React.useState(false);
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  async function refreshAll(): Promise<void> {
    const res = await fetch("/api/hospital/staff", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      staff: HospitalStaffMember[];
      codes: HospitalInviteCodeView[];
    };
    setStaff(json.staff);
    setCodes(json.codes);
  }

  async function handleGenerateCode(): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/hospital/invite-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const json = (await res.json()) as {
        code?: HospitalInviteCodeView;
        error?: string;
      };
      if (!res.ok || !json.code) {
        setError(json.error ?? "Unable to generate staff code.");
        return;
      }
      setCodes((prev) => [json.code!, ...prev]);
      setSuccessMsg(
        `Generated single-use ${role} code ${json.code.code} (expires in 7 days).`
      );
    } catch {
      setError("Network error while generating code.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopy(item: HospitalInviteCodeView): Promise<void> {
    try {
      await navigator.clipboard.writeText(item.code);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError("Could not copy automatically. Please copy the code manually.");
    }
  }

  async function handleToggleActive(member: HospitalStaffMember): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setBusyUserId(member.id);
    try {
      const res = await fetch(`/api/hospital/staff/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !member.isActive }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to update staff status.");
        return;
      }
      await refreshAll();
      setSuccessMsg(
        `${member.name} has been ${member.isActive ? "disabled" : "re-enabled"}.`
      );
    } catch {
      setError("Network error while updating staff member.");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleRemove(member: HospitalStaffMember): Promise<void> {
    setError(null);
    setSuccessMsg(null);
    setBusyUserId(member.id);
    try {
      const res = await fetch(`/api/hospital/staff/${member.id}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to remove staff member.");
        return;
      }
      await refreshAll();
      setSuccessMsg(
        `${member.name} has been deactivated and signed out. Historical bills and records are preserved.`
      );
    } catch {
      setError("Network error while removing staff member.");
    } finally {
      setBusyUserId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
          <Users className="size-3.5 text-[#00685F]" />
          STAFF &amp; INVITE CODES
        </div>
        <h1 className="editorial-heading mt-1.5">Staff Management</h1>
        <p className="text-sm text-[#475569]">
          Generate single-use hospital codes (valid for 7 days). Staff sign up
          with the code and automatically join your hospital with the assigned
          role.
        </p>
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

      {/* Code Generator */}
      <section className="glass-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-heading text-xl font-bold text-[#0F172A]">
              <KeyRound className="size-4 text-[#00685F]" />
              Generate Staff Signup Code
            </h2>
            <p className="text-xs text-[#475569]">
              Works once only and automatically expires after 7 days.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StaffRoleSelect
              value={role}
              onChange={setRole}
              className="w-44"
              showSublabels
            />
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateCode()}
              className="glass-btn-solid h-10 px-5 text-xs"
            >
              {generating ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Plus className="size-3.5" />
              )}
              Generate Code
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-[11px] font-bold text-[#475569] uppercase">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Expires</th>
                <th className="py-2 pr-3">Used By</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50">
              {codes.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-6 text-center text-xs text-[#64748B]"
                  >
                    No staff codes generated yet.
                  </td>
                </tr>
              ) : (
                codes.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#0F172A]">
                      {c.code}
                    </td>
                    <td className="py-2.5 pr-3 font-bold text-[#334155]">
                      {c.role}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          c.status === "ACTIVE"
                            ? "bg-[#E6F4F1] text-[#003732]"
                            : c.status === "USED"
                              ? "bg-slate-200 text-slate-700"
                              : "bg-[#FFE4E6] text-[#881337]"
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-[#475569]">
                      {fmtDate(c.expiresAt)}
                    </td>
                    <td className="py-2.5 pr-3 text-[#475569]">
                      {c.usedByName ?? "—"}
                    </td>
                    <td className="py-2.5 text-right">
                      {c.status === "ACTIVE" ? (
                        <button
                          type="button"
                          onClick={() => void handleCopy(c)}
                          className="glass-btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-[11px]"
                        >
                          {copiedId === c.id ? (
                            <>
                              <Check className="size-3 text-[#00685F]" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="size-3" />
                              Copy
                            </>
                          )}
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-[#94A3B8]">
                          Closed
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Staff Directory */}
      <section className="glass-card space-y-4 p-6">
        <h2 className="font-heading text-xl font-bold text-[#0F172A]">
          Hospital Team ({staff.length})
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/70 text-[11px] font-bold text-[#475569] uppercase">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Details</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/50">
              {staff.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="py-6 text-center text-xs text-[#64748B]"
                  >
                    No staff members yet. Generate a code above and share it
                    with your team.
                  </td>
                </tr>
              ) : (
                staff.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 pr-3">
                      <p className="font-bold text-[#0F172A]">{m.name}</p>
                      <p className="font-mono text-[11px] text-[#64748B]">
                        {m.email}
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-bold text-[#334155]">
                      {m.role}
                    </td>
                    <td className="py-3 pr-3 text-[#475569]">{m.detail}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                          m.isActive
                            ? "bg-[#E6F4F1] text-[#003732]"
                            : "bg-[#FFE4E6] text-[#881337]"
                        }`}
                      >
                        {m.isActive ? "ACTIVE" : "DISABLED"}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyUserId === m.id}
                          onClick={() => void handleToggleActive(m)}
                          className="glass-btn-secondary inline-flex h-8 items-center gap-1 px-3 text-[11px]"
                        >
                          {m.isActive ? (
                            <>
                              <UserX className="size-3 text-[#E11D48]" />
                              Disable
                            </>
                          ) : (
                            <>
                              <UserCheck className="size-3 text-[#00685F]" />
                              Enable
                            </>
                          )}
                        </button>
                        {m.isActive && (
                          <button
                            type="button"
                            disabled={busyUserId === m.id}
                            onClick={() => void handleRemove(m)}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-[#E11D48]/30 bg-[#FFE4E6]/70 px-3 text-[11px] font-bold text-[#881337] transition-colors hover:bg-[#FFE4E6]"
                          >
                            <Trash2 className="size-3" />
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
