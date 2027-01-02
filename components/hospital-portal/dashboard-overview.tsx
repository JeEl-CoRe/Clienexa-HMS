"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BedDouble,
  Building2,
  FileText,
  IndianRupee,
  KeyRound,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { HospitalOverviewData } from "@/lib/services/hospital-dashboard";
import type { HospitalSubscriptionState } from "@/lib/services/subscriptions";
import { formatSubscriptionPrice, SUBSCRIPTION_PLANS } from "@/lib/config/subscription-plans";

interface HospitalDashboardOverviewProps {
  overview: HospitalOverviewData;
  subscription: HospitalSubscriptionState;
}

export function HospitalDashboardOverview({
  overview,
  subscription,
}: HospitalDashboardOverviewProps): React.JSX.Element {
  const plan = subscription.planCode
    ? SUBSCRIPTION_PLANS[subscription.planCode]
    : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/85 px-3 py-0.5 font-mono text-[11px] font-bold text-[#003732]">
            <Building2 className="size-3.5 text-[#00685F]" />
            HOSPITAL MANAGEMENT PORTAL
          </div>
          <h1 className="editorial-heading mt-1.5">{overview.hospitalName}</h1>
          <p className="text-sm text-[#475569]">
            Live overview of staff, patients, beds, revenue, and subscription
            access.
          </p>
        </div>

        <Link
          href="/hospital/plan"
          className="glass-btn-secondary h-10 px-4 text-xs"
        >
          <ShieldCheck className="size-3.5 text-[#00685F]" />
          {plan ? `${plan.name} · Active` : "Manage Plan"}
        </Link>
      </header>

      {/* Summary KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#475569]">Active Staff</span>
            <Users className="size-4 text-[#00685F]" />
          </div>
          <p className="mt-2 font-sans text-3xl font-extrabold tabular-nums text-[#0F172A]">
            {overview.staffCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#475569]">
            {overview.doctorCount} Dr · {overview.receptionistCount} Rec ·{" "}
            {overview.pharmacyCount} Phm
          </p>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#475569]">Patients</span>
            <Users className="size-4 text-[#0284C7]" />
          </div>
          <p className="mt-2 font-sans text-3xl font-extrabold tabular-nums text-[#0F172A]">
            {overview.patientsCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#475569]">
            Registered at hospital
          </p>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#475569]">
              Available Beds
            </span>
            <BedDouble className="size-4 text-[#00685F]" />
          </div>
          <p className="mt-2 font-sans text-3xl font-extrabold tabular-nums text-[#00685F]">
            {overview.availableBeds}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#475569]">
            of {overview.totalBeds} visible beds
          </p>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#475569]">
              Occupied Beds
            </span>
            <BedDouble className="size-4 text-[#E11D48]" />
          </div>
          <p className="mt-2 font-sans text-3xl font-extrabold tabular-nums text-[#0F172A]">
            {overview.occupiedBeds}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#475569]">
            {overview.hasIcu ? "Includes ICU wards" : "ICU locked on plan"}
          </p>
        </div>

        <div className="glass-card p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#475569]">
              Today&apos;s Revenue
            </span>
            <IndianRupee className="size-4 text-[#00685F]" />
          </div>
          <p className="mt-2 font-sans text-2xl font-extrabold tabular-nums text-[#0F172A]">
            {formatSubscriptionPrice(overview.todayRevenue)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#475569]">
            Collected payments today
          </p>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/hospital/staff"
          className="glass-card flex flex-col justify-between gap-4 p-5 transition-colors hover:border-[#00685F]/40"
        >
          <div className="space-y-1.5">
            <KeyRound className="size-5 text-[#00685F]" />
            <h2 className="font-heading text-xl font-bold text-[#0F172A]">
              Staff &amp; Codes
            </h2>
            <p className="text-xs text-[#475569]">
              Generate single-use 7-day codes for Doctor, Receptionist, or
              Pharmacy signup. {overview.activeCodesCount} active code(s).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#00685F]">
            Manage Staff <ArrowRight className="size-3.5" />
          </span>
        </Link>

        <Link
          href="/hospital/beds"
          className="glass-card flex flex-col justify-between gap-4 p-5 transition-colors hover:border-[#00685F]/40"
        >
          <div className="space-y-1.5">
            <BedDouble className="size-5 text-[#00685F]" />
            <h2 className="font-heading text-xl font-bold text-[#0F172A]">
              Wards &amp; Beds
            </h2>
            <p className="text-xs text-[#475569]">
              Add or edit wards, physical bed numbers, maintenance status, and
              price per day.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#00685F]">
            Manage Beds <ArrowRight className="size-3.5" />
          </span>
        </Link>

        <Link
          href="/hospital/bill-settings"
          className="glass-card flex flex-col justify-between gap-4 p-5 transition-colors hover:border-[#00685F]/40"
        >
          <div className="space-y-1.5">
            <FileText className="size-5 text-[#00685F]" />
            <h2 className="font-heading text-xl font-bold text-[#0F172A]">
              Bill Settings
            </h2>
            <p className="text-xs text-[#475569]">
              Customize logo, GSTIN, bank/UPI details, service rates, GST rates,
              and preview A4 bills.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#00685F]">
            Edit Settings <ArrowRight className="size-3.5" />
          </span>
        </Link>

        <Link
          href="/hospital/plan"
          className="glass-card flex flex-col justify-between gap-4 p-5 transition-colors hover:border-[#00685F]/40"
        >
          <div className="space-y-1.5">
            <ShieldCheck className="size-5 text-[#00685F]" />
            <h2 className="font-heading text-xl font-bold text-[#0F172A]">
              My Plan
            </h2>
            <p className="text-xs text-[#475569]">
              View expiry date, renew Monthly/Yearly plan, or unlock the ICU
              Module anytime.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#00685F]">
            View Plan <ArrowRight className="size-3.5" />
          </span>
        </Link>
      </section>
    </div>
  );
}
