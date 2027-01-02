"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Swal from "sweetalert2";
import {
  Activity,
  BedDouble,
  Calendar,
  CheckCircle2,
  CreditCard,
  HeartPulse,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  BED_BOOKING_ADDON_CONFIG,
  formatSubscriptionPrice,
  getAddonPrice,
  ICU_ADDON_CONFIG,
  LOCKED_CORE_MODULES,
  OT_ADDON_CONFIG,
  SUBSCRIPTION_ADDON_MAP,
  SUBSCRIPTION_PLANS,
  type SubscriptionAddonCode,
} from "@/lib/config/subscription-plans";
import type { HospitalSubscriptionState } from "@/lib/services/subscriptions";

interface MySubscriptionViewProps {
  initialSubscription: HospitalSubscriptionState;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

const BILLING_MODE_LABEL: Record<
  HospitalSubscriptionState["billingMode"],
  string
> = {
  OPD_ONLY: "OPD Consultancy Billing",
  IPD_BED: "Inpatient Bed Billing",
  ICU_ONLY: "OPD + Direct ICU Billing",
  IPD_BED_AND_ICU: "Full Bed + ICU Transfer Billing",
};

export function MySubscriptionView({
  initialSubscription,
}: MySubscriptionViewProps): React.JSX.Element {
  const router = useRouter();
  const [sub, setSub] =
    React.useState<HospitalSubscriptionState>(initialSubscription);
  const [busyAddon, setBusyAddon] =
    React.useState<SubscriptionAddonCode | null>(null);

  const plan = sub.planCode ? SUBSCRIPTION_PLANS[sub.planCode] : null;

  async function handleBuyAddon(
    addonCode: SubscriptionAddonCode
  ): Promise<void> {
    if (!sub.planCode) return;
    const cfg = SUBSCRIPTION_ADDON_MAP[addonCode];
    const upgradePrice = getAddonPrice(sub.planCode, addonCode);

    const confirm = await Swal.fire({
      title: `Add ${cfg.name}`,
      html: `
        <div style="text-align:left;font-size:13px;line-height:1.5;color:#1e293b;border:1px solid #cbd5e1;border-radius:10px;padding:12px 14px;background:#f8fafc;">
          <div><strong>Hospital:</strong> ${sub.hospitalName}</div>
          <div><strong>Current Plan:</strong> ${plan?.name ?? sub.planCode}</div>
          <div style="margin:6px 0;"><strong>Add-on:</strong> ${cfg.name}</div>
          <div style="font-size:12px;color:#475569;margin-bottom:8px;">
            ${cfg.description}
          </div>
          <div style="border-top:1px solid #cbd5e1;padding-top:8px;display:flex;justify-content:space-between;font-size:15px;font-weight:800;color:#0f172a;">
            <span>Total Payable (Demo)</span>
            <span>${formatSubscriptionPrice(upgradePrice)}</span>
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

    if (!confirm.isConfirmed) return;

    setBusyAddon(addonCode);
    void Swal.fire({
      title: "Processing Payment...",
      text: `Unlocking ${cfg.name} for your hospital (Demo mode)`,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => {
        Swal.showLoading();
      },
    });

    try {
      const res = await fetch("/api/receptionist/subscription/addon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addonCode }),
      });
      const json = (await res.json()) as {
        subscription?: HospitalSubscriptionState;
        error?: string;
      };

      if (!res.ok || !json.subscription) {
        await Swal.fire({
          title: "Upgrade Failed",
          text: json.error ?? `Unable to unlock ${cfg.name}.`,
          icon: "error",
          confirmButtonColor: "#00685F",
        });
        return;
      }

      setSub(json.subscription);
      await Swal.fire({
        title: "Payment Successful",
        text: `${cfg.name} is now unlocked across your hospital portal!`,
        icon: "success",
        confirmButtonColor: "#00685F",
      });
      router.refresh();
    } catch {
      await Swal.fire({
        title: "Network Error",
        text: `Could not complete ${cfg.name} payment. Please try again.`,
        icon: "error",
        confirmButtonColor: "#00685F",
      });
    } finally {
      setBusyAddon(null);
    }
  }

  const bedUpgradePrice = sub.planCode
    ? getAddonPrice(sub.planCode, "BED_BOOKING")
    : BED_BOOKING_ADDON_CONFIG.monthlyPrice;
  const icuUpgradePrice = sub.planCode
    ? getAddonPrice(sub.planCode, "ICU")
    : ICU_ADDON_CONFIG.monthlyPrice;
  const otUpgradePrice = sub.planCode
    ? getAddonPrice(sub.planCode, "OT")
    : OT_ADDON_CONFIG.monthlyPrice;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
            <ShieldCheck className="size-3.5 text-[#00685F]" />
            HOSPITAL SUBSCRIPTION
          </div>
          <h1 className="editorial-heading mt-1.5">My Subscription</h1>
          <p className="text-sm text-[#475569]">
            {sub.hospitalName} · Doctor, Patient, and Pharmacy accounts operate
            under this hospital plan.
          </p>
        </div>

        <Link
          href="/receptionist/choose-plan"
          className="glass-btn-secondary h-10 px-4 text-xs"
        >
          <CreditCard className="size-3.5 text-[#00685F]" />
          {sub.hasActivePlan ? "Change / Renew Plan" : "Choose Your Plan"}
        </Link>
      </header>

      {/* Current Plan Summary */}
      <section className="glass-card space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/70 pb-4">
          <div>
            <p className="text-xs font-bold text-[#475569] uppercase">
              Active Plan
            </p>
            <h2 className="mt-1 font-heading text-3xl font-bold text-[#0F172A]">
              {plan ? plan.name : "No Active Plan"}
            </h2>
            <p className="mt-1 text-xs font-bold text-[#00685F]">
              Billing Mode: {BILLING_MODE_LABEL[sub.billingMode]}
            </p>
            {sub.paymentRef && (
              <p className="mt-0.5 font-mono text-[11px] text-[#475569]">
                Ref: {sub.paymentRef}
              </p>
            )}
          </div>

          <span
            className={`rounded-full border px-3.5 py-1 font-mono text-xs font-bold ${
              sub.hasActivePlan
                ? "border-[#00685F]/35 bg-[#E6F4F1] text-[#003732]"
                : "border-[#E11D48]/35 bg-[#FFE4E6] text-[#881337]"
            }`}
          >
            {sub.status}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="glass-inset p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#475569] uppercase">
              <Calendar className="size-3.5 text-[#00685F]" />
              Started On
            </p>
            <p className="mt-1 text-sm font-bold text-[#0F172A]">
              {fmtDate(sub.startsAt)}
            </p>
          </div>
          <div className="glass-inset p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#475569] uppercase">
              <Calendar className="size-3.5 text-[#00685F]" />
              Expires On
            </p>
            <p className="mt-1 text-sm font-bold text-[#0F172A]">
              {fmtDate(sub.expiresAt)}
            </p>
          </div>
          <div className="glass-inset p-4">
            <p className="text-[11px] font-bold text-[#475569] uppercase">
              Total Plan Price
            </p>
            <p className="mt-1 font-mono text-lg font-extrabold text-[#003732]">
              {formatSubscriptionPrice(sub.totalPrice)}
            </p>
          </div>
        </div>

        {/* Included Core Modules */}
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#0F172A]">
            <Lock className="size-3.5 text-[#00685F]" />
            Included Core Modules
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {LOCKED_CORE_MODULES.map((mod) => (
              <div
                key={mod.code}
                className="flex items-center gap-2 rounded-xl border border-white/80 bg-white/50 px-3 py-2 text-xs font-bold text-[#0F172A]"
              >
                <CheckCircle2 className="size-4 text-[#00685F]" />
                {mod.label}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bed Booking Module Add-on Card (ONLY shown if hospital configured normal ward beds) */}
      {sub.hospitalHasNormalBeds && (
        <section className="glass-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <BedDouble className="size-5 text-[#00685F]" />
              <h3 className="font-heading text-2xl font-bold text-[#0F172A]">
                {BED_BOOKING_ADDON_CONFIG.name}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  sub.hasBedBooking
                    ? "bg-[#00685F] text-white"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {sub.hasBedBooking ? "UNLOCKED" : "LOCKED"}
              </span>
            </div>
            <p className="max-w-xl text-xs text-[#475569]">
              {BED_BOOKING_ADDON_CONFIG.description}
            </p>
            {sub.hasBedBooking && sub.bedBookingPurchasedAt && (
              <p className="font-mono text-[11px] text-[#00685F]">
                Activated on {fmtDate(sub.bedBookingPurchasedAt)}
              </p>
            )}
          </div>

          {sub.hasBedBooking ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-4 py-2 text-xs font-bold text-[#003732]">
              <CheckCircle2 className="size-4 text-[#00685F]" />
              Bed Booking Active
            </div>
          ) : sub.hasActivePlan ? (
            <button
              type="button"
              disabled={busyAddon !== null}
              onClick={() => void handleBuyAddon("BED_BOOKING")}
              className="glass-btn-solid h-11 shrink-0 px-6 text-xs"
            >
              <CreditCard className="size-4" />
              {busyAddon === "BED_BOOKING"
                ? "Processing..."
                : `Buy Bed Booking (+${formatSubscriptionPrice(bedUpgradePrice)})`}
            </button>
          ) : (
            <Link
              href="/receptionist/choose-plan"
              className="glass-btn-solid h-11 shrink-0 px-6 text-xs"
            >
              Activate Plan First
            </Link>
          )}
        </section>
      )}

      {/* Emergency & ICU Module Add-on Card (independent; ONLY shown if hospital configured ICU beds) */}
      {sub.hospitalHasIcuBeds && (
        <section className="glass-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <HeartPulse className="size-5 text-[#E11D48]" />
              <h3 className="font-heading text-2xl font-bold text-[#0F172A]">
                {ICU_ADDON_CONFIG.name}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  sub.hasIcu
                    ? "bg-[#00685F] text-white"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {sub.hasIcu ? "UNLOCKED" : "LOCKED"}
              </span>
            </div>
            <p className="max-w-xl text-xs text-[#475569]">
              {ICU_ADDON_CONFIG.description}
            </p>
            {sub.hasIcu && sub.icuPurchasedAt && (
              <p className="font-mono text-[11px] text-[#00685F]">
                Activated on {fmtDate(sub.icuPurchasedAt)}
              </p>
            )}
          </div>

          {sub.hasIcu ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-4 py-2 text-xs font-bold text-[#003732]">
              <CheckCircle2 className="size-4 text-[#00685F]" />
              Emergency &amp; ICU Active
            </div>
          ) : sub.hasActivePlan ? (
            <button
              type="button"
              disabled={busyAddon !== null}
              onClick={() => void handleBuyAddon("ICU")}
              className="glass-btn-solid h-11 shrink-0 px-6 text-xs"
            >
              <CreditCard className="size-4" />
              {busyAddon === "ICU"
                ? "Processing..."
                : `Buy Emergency & ICU (+${formatSubscriptionPrice(icuUpgradePrice)})`}
            </button>
          ) : (
            <Link
              href="/receptionist/choose-plan"
              className="glass-btn-solid h-11 shrink-0 px-6 text-xs"
            >
              Activate Plan First
            </Link>
          )}
        </section>
      )}

      {/* Operation Theater (OT) Module Add-on Card (independent; ONLY shown if hospital configured OT rooms) */}
      {sub.hospitalHasOtRooms && (
        <section className="glass-card flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Activity className="size-5 text-[#00685F]" />
              <h3 className="font-heading text-2xl font-bold text-[#0F172A]">
                {OT_ADDON_CONFIG.name}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  sub.hasOt
                    ? "bg-[#00685F] text-white"
                    : "bg-amber-100 text-amber-900"
                }`}
              >
                {sub.hasOt ? "UNLOCKED" : "LOCKED"}
              </span>
            </div>
            <p className="max-w-xl text-xs text-[#475569]">
              {OT_ADDON_CONFIG.description}
            </p>
            {sub.hasOt && sub.otPurchasedAt && (
              <p className="font-mono text-[11px] text-[#00685F]">
                Activated on {fmtDate(sub.otPurchasedAt)}
              </p>
            )}
          </div>

          {sub.hasOt ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-[#00685F]/35 bg-[#E6F4F1] px-4 py-2 text-xs font-bold text-[#003732]">
              <CheckCircle2 className="size-4 text-[#00685F]" />
              Operation Theater Active
            </div>
          ) : sub.hasActivePlan ? (
            <button
              type="button"
              disabled={busyAddon !== null}
              onClick={() => void handleBuyAddon("OT")}
              className="glass-btn-solid h-11 shrink-0 px-6 text-xs"
            >
              <CreditCard className="size-4" />
              {busyAddon === "OT"
                ? "Processing..."
                : `Buy Operation Theater (+${formatSubscriptionPrice(otUpgradePrice)})`}
            </button>
          ) : (
            <Link
              href="/receptionist/choose-plan"
              className="glass-btn-solid h-11 shrink-0 px-6 text-xs"
            >
              Activate Plan First
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
