import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, RefreshCw, ShieldAlert } from "lucide-react";
import { LogoutButton } from "@/components/auth/logout-button";
import { ROLE_HOME_PATH, ROLE_LABELS } from "@/lib/auth/constants";
import { getVerifiedSession } from "@/lib/auth/session";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";

async function SubscriptionRequiredContent(): Promise<React.JSX.Element> {
  const user = await getVerifiedSession();

  if (!user) {
    redirect("/");
  }

  if (
    user.role !== "HOSPITAL" &&
    user.role !== "RECEPTIONIST" &&
    user.role !== "DOCTOR" &&
    user.role !== "PHARMACY"
  ) {
    redirect(ROLE_HOME_PATH[user.role]);
  }

  const sub = user.hospitalId
    ? await getHospitalSubscriptionState(user.hospitalId)
    : null;

  if (sub?.hasActivePlan) {
    redirect(ROLE_HOME_PATH[user.role]);
  }

  if (user.role === "HOSPITAL") {
    redirect("/hospital/choose-plan");
  }

  const isExpired = Boolean(sub?.isExpired);
  const hospitalName = sub?.hospitalName ?? user.hospitalName ?? "Your Hospital";
  const expiredDateLabel = sub?.expiresAt
    ? new Date(sub.expiresAt).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  return (
    <div className="glass-card w-full max-w-lg p-8 text-center">
      <div className="mb-5 flex justify-center">
        <Image
          src="/images/clienexa-logo.png"
          alt="Clienexa — Hospital Management Software"
          width={900}
          height={327}
          priority
          className="h-10 w-auto object-contain"
        />
      </div>

      <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full border border-[#D97706]/30 bg-[#FEF3C7]/85 text-[#B45309]">
        <ShieldAlert className="size-6" />
      </div>

      <p className="font-mono text-xs font-semibold tracking-wider text-[#B45309] uppercase">
        402 · {isExpired ? "SUBSCRIPTION EXPIRED" : "SUBSCRIPTION REQUIRED"}
      </p>

      <h1 className="editorial-heading mt-1.5">
        {isExpired
          ? "Hospital Subscription Expired"
          : "Hospital Subscription Inactive"}
      </h1>

      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/55 px-3.5 py-1 text-xs font-bold text-[#0F172A]">
        <Building2 className="size-3.5 text-[#00685F]" />
        <span>{hospitalName}</span>
        <span className="text-[#94A3B8]">·</span>
        <span className="text-[#00685F]">{ROLE_LABELS[user.role]}</span>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-[#475569]">
        {isExpired
          ? `Your hospital's Clienexa subscription expired${expiredDateLabel ? ` on ${expiredDateLabel}` : ""}. Portal access for ${ROLE_LABELS[user.role]} staff is paused until the hospital owner renews the plan from the Hospital Dashboard.`
          : `Your hospital has not activated a Clienexa subscription yet. Ask your hospital owner to activate a plan from the Hospital Dashboard to unlock ${ROLE_LABELS[user.role]} access.`}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href={ROLE_HOME_PATH[user.role]}
          className="glass-btn-primary inline-flex h-10 items-center gap-2 px-5 text-xs font-bold"
        >
          <RefreshCw className="size-3.5" />
          <span>Check Subscription Status</span>
        </Link>
        <LogoutButton />
      </div>
    </div>
  );
}

export default function SubscriptionRequiredPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <React.Suspense
        fallback={
          <div className="glass-card h-72 w-full max-w-lg animate-pulse" />
        }
      >
        <SubscriptionRequiredContent />
      </React.Suspense>
    </div>
  );
}
