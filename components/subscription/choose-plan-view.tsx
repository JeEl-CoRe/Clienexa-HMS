"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Swal from "sweetalert2";
import {
  Check,
  CreditCard,
  HeartPulse,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  calculatePlanTotal,
  formatSubscriptionPrice,
  ICU_ADDON_CONFIG,
  LOCKED_CORE_MODULES,
  SUBSCRIPTION_PLANS,
  type SubscriptionPlanCode,
} from "@/lib/config/subscription-plans";
import type { HospitalSubscriptionState } from "@/lib/services/subscriptions";

interface ChoosePlanViewProps {
  hospitalName: string;
  currentSubscription: HospitalSubscriptionState;
}

export function ChoosePlanView({
  hospitalName,
  currentSubscription,
}: ChoosePlanViewProps): React.JSX.Element {
  const router = useRouter();
  const canSelectIcu = currentSubscription.hospitalHasIcuBeds;
  const [includeIcuByPlan, setIncludeIcuByPlan] = React.useState<
    Record<SubscriptionPlanCode, boolean>
  >({
    MONTHLY: false,
    YEARLY: false,
  });
  const [busyPlan, setBusyPlan] = React.useState<SubscriptionPlanCode | null>(
    null
  );

  function toggleIcuForPlan(planCode: SubscriptionPlanCode): void {
    if (!canSelectIcu) return;
    setIncludeIcuByPlan((prev) => ({
      ...prev,
      [planCode]: !prev[planCode],
    }));
  }

  async function handlePay(planCode: SubscriptionPlanCode): Promise<void> {
    const plan = SUBSCRIPTION_PLANS[planCode];
    const includeIcu = canSelectIcu && includeIcuByPlan[planCode];
    const icuPrice = includeIcu ? plan.icuAddonPrice : 0;
    const total = calculatePlanTotal(planCode, includeIcu);

    const coreListHtml = LOCKED_CORE_MODULES.map(
      (m) => `<li style="margin:2px 0;">✓ ${m.label}</li>`
    ).join("");
    const icuHtml = canSelectIcu
      ? includeIcu
        ? `<li style="margin:4px 0;font-weight:700;color:#00685F;">✓ ${ICU_ADDON_CONFIG.name} (+${formatSubscriptionPrice(icuPrice)})</li>`
        : `<li style="margin:4px 0;color:#64748B;">✗ ${ICU_ADDON_CONFIG.name} (Not selected — locked)</li>`
      : "";

    const confirm = await Swal.fire({
      title: `Confirm ${plan.name}`,
      html: `
        <div style="text-align:left;font-size:13px;line-height:1.5;color:#1e293b;border:1px solid #cbd5e1;border-radius:10px;padding:12px 14px;background:#f8fafc;">
          <div style="margin-bottom:8px;"><strong>Hospital:</strong> ${hospitalName}</div>
          <div style="margin-bottom:8px;"><strong>Duration:</strong> ${plan.durationLabel} (${formatSubscriptionPrice(plan.basePrice)})</div>
          <div style="margin-bottom:4px;"><strong>Selected Modules:</strong></div>
          <ul style="list-style:none;padding-left:6px;margin:0 0 10px 0;">
            ${coreListHtml}
            ${icuHtml}
          </ul>
          <div style="border-top:1px solid #cbd5e1;padding-top:8px;display:flex;justify-content:space-between;font-size:15px;font-weight:800;color:#0f172a;">
            <span>Total Payable (Demo)</span>
            <span>${formatSubscriptionPrice(total)}</span>
          </div>
        </div>
      `,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Confirm",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#00685F",
      cancelButtonColor: "#64748B",
      reverseButtons: true,
    });

    if (!confirm.isConfirmed) {
      return;
    }

    setBusyPlan(planCode);
    void Swal.fire({
      title: "Processing Payment...",
      text: "Activating your hospital subscription (Demo mode)",
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => {
        Swal.showLoading();
      },
    });

    try {
      const res = await fetch("/api/receptionist/subscription/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode, includeIcu }),
      });
      const json = (await res.json()) as {
        subscription?: HospitalSubscriptionState;
        error?: string;
      };

      if (!res.ok || !json.subscription) {
        await Swal.fire({
          title: "Payment Failed",
          text: json.error ?? "Unable to activate subscription.",
          icon: "error",
          confirmButtonColor: "#00685F",
        });
        return;
      }

      await Swal.fire({
        title: "Payment Successful",
        text: `${plan.name} is now active${
          canSelectIcu
            ? includeIcu
              ? " with Emergency & ICU Module unlocked"
              : " (Emergency & ICU Module not selected)"
            : ""
        }!`,
        icon: "success",
        confirmButtonText: "Open Dashboard",
        confirmButtonColor: "#00685F",
      });

      router.push("/receptionist");
      router.refresh();
    } catch {
      await Swal.fire({
        title: "Network Error",
        text: "Could not complete demo payment. Please try again.",
        icon: "error",
        confirmButtonColor: "#00685F",
      });
    } finally {
      setBusyPlan(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 py-4">
      <header className="space-y-2 text-center">
        <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3.5 py-1 font-mono text-[11px] font-bold text-[#003732]">
          <ShieldCheck className="size-3.5 text-[#00685F]" />
          {hospitalName} · SUBSCRIPTION
        </div>
        <h1 className="editorial-display text-3xl sm:text-4xl">
          Choose Your Plan
        </h1>
        <p className="mx-auto max-w-xl text-sm text-[#475569]">
          {currentSubscription.isExpired
            ? "Your previous subscription has expired. Renew below to unlock full management — all existing hospital records and admitted patients are safe."
            : "Activate a plan for your hospital owner account. Doctor, Patient, and Pharmacy accounts of your hospital work under this plan."}
        </p>
      </header>

      {/* Side-by-Side Classic Plan Cards */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {(["MONTHLY", "YEARLY"] as const).map((code) => {
          const plan = SUBSCRIPTION_PLANS[code];
          const includeIcu = canSelectIcu && includeIcuByPlan[code];
          const total = calculatePlanTotal(code, includeIcu);
          const isBusy = busyPlan === code;

          return (
            <article
              key={code}
              className={`glass-card flex flex-col justify-between gap-6 p-7 ${
                code === "YEARLY" ? "ring-2 ring-[#00685F]/40" : ""
              }`}
            >
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-200/70 pb-4">
                  <div>
                    <h2 className="font-heading text-2xl font-bold text-[#0F172A]">
                      {plan.name}
                    </h2>
                    <p className="text-xs text-[#475569]">{plan.tagline}</p>
                  </div>
                  {plan.badge && (
                    <span className="rounded-full border border-[#00685F]/30 bg-[#00685F] px-3 py-0.5 text-[10px] font-bold text-white uppercase">
                      {plan.badge}
                    </span>
                  )}
                </div>

                {/* Live Total Price */}
                <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-4">
                  <p className="text-[11px] font-bold tracking-wide text-[#475569] uppercase">
                    Total ({plan.durationLabel})
                  </p>
                  <p className="mt-1 font-sans text-4xl font-extrabold tabular-nums text-[#0F172A]">
                    {formatSubscriptionPrice(total)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-[#475569]">
                    Base {formatSubscriptionPrice(plan.basePrice)}
                    {canSelectIcu
                      ? includeIcu
                        ? ` + Emergency & ICU ${formatSubscriptionPrice(plan.icuAddonPrice)}`
                        : " · Emergency & ICU not included"
                      : " · Core hospital modules"}
                  </p>
                </div>

                {/* Included Core Modules + Optional ICU Toggle Inside Card */}
                <div className="space-y-2">
                  <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0F172A]">
                    <Lock className="size-3.5 text-[#00685F]" />
                    Included Core Modules (Locked)
                  </p>
                  <ul className="space-y-1.5">
                    {LOCKED_CORE_MODULES.map((mod) => (
                      <li
                        key={mod.code}
                        className="flex items-start gap-2.5 rounded-xl border border-white/80 bg-white/45 px-3 py-2 text-xs"
                      >
                        <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                          <Check
                            className="size-4 text-[#00685F]"
                            strokeWidth={2.5}
                          />
                        </span>
                        <div className="flex-1">
                          <span className="font-bold text-[#0F172A]">
                            {mod.label}
                          </span>
                          <span className="ml-1.5 text-[#475569]">
                            — {mod.description}
                          </span>
                        </div>
                      </li>
                    ))}

                    {/* Optional Selectable Emergency & ICU Module inside each Plan Card (only when hospital has ICU beds) */}
                    {canSelectIcu && (
                      <li>
                        <label
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                            includeIcu
                              ? "border-[#00685F]/45 bg-[#E6F4F1]/80"
                              : "border-dashed border-slate-300/90 bg-white/60 hover:border-[#00685F]/45 hover:bg-white/85"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={includeIcu}
                            onChange={() => toggleIcuForPlan(code)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className="mt-0.5 flex size-4 shrink-0 items-center justify-center"
                          >
                            {includeIcu ? (
                              <Check
                                className="size-4 text-[#00685F]"
                                strokeWidth={2.75}
                              />
                            ) : (
                              <span className="block size-4 rounded-[4px] border-[1.75px] border-slate-400 bg-white" />
                            )}
                          </span>
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#0F172A]">
                                <HeartPulse className="size-3.5 text-[#E11D48]" />
                                {ICU_ADDON_CONFIG.name}
                                <span className="rounded-full border border-[#00685F]/25 bg-[#E6F4F1] px-2 py-0.5 font-mono text-[9px] font-bold text-[#003732] uppercase">
                                  Optional
                                </span>
                              </span>
                              <span className="font-mono text-[11px] font-extrabold text-[#00685F]">
                                +{formatSubscriptionPrice(plan.icuAddonPrice)}/
                                {code === "YEARLY" ? "yr" : "mo"}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#475569]">
                              {ICU_ADDON_CONFIG.description}
                            </p>
                          </div>
                        </label>
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              <button
                type="button"
                disabled={busyPlan !== null}
                onClick={() => void handlePay(code)}
                className="glass-btn-solid h-12 w-full px-6 text-sm"
              >
                <CreditCard className="size-4" />
                {isBusy
                  ? "Processing..."
                  : `Pay ${formatSubscriptionPrice(total)} (${plan.code === "YEARLY" ? "Yearly" : "Monthly"})`}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
