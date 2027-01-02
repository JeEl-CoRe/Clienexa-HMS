export type SubscriptionPlanCode = "MONTHLY" | "YEARLY";
export type SubscriptionAddonCode = "ICU" | "BED_BOOKING" | "OT";

export interface CoreModuleItem {
  code: string;
  label: string;
  description: string;
}

export interface SubscriptionPlanConfig {
  code: SubscriptionPlanCode;
  name: string;
  tagline: string;
  basePrice: number;
  durationLabel: string;
  durationMonths: number;
  bedBookingAddonPrice: number;
  icuAddonPrice: number;
  otAddonPrice: number;
  badge?: string;
}

export interface SubscriptionAddonConfig {
  code: SubscriptionAddonCode;
  name: string;
  description: string;
  monthlyPrice: number;
  yearlyPrice: number;
}

/**
 * Single source of truth for all subscription pricing and included features.
 * Change any price here and all plan cards, SweetAlert2 dialogs, APIs, and totals update automatically.
 */
export const SUBSCRIPTION_CURRENCY = "INR";
export const SUBSCRIPTION_CURRENCY_SYMBOL = "₹";

export const LOCKED_CORE_MODULES: readonly CoreModuleItem[] = [
  {
    code: "RECEPTIONIST",
    label: "Receptionist",
    description: "Queue, walk-in patients, vitals, and hospital overview",
  },
  {
    code: "DOCTOR",
    label: "Doctor",
    description: "Consultations, reports, prescriptions, and patient history",
  },
  {
    code: "PATIENT",
    label: "Patient",
    description: "Doctor booking, live queue, reports, and prescriptions",
  },
  {
    code: "PHARMACY",
    label: "Pharmacy",
    description: "Medicine queue, stock status, and dispensing history",
  },
  {
    code: "BED_BOOKING",
    label: "Bed Booking",
    description: "Routine inpatient admissions, transfers, discharges & bed grid",
  },
  {
    code: "BILLING",
    label: "Billing",
    description: "Provisional & final bills, GST, payments, print & A4 PDF export",
  },
] as const;

export const SUBSCRIPTION_PLANS: Record<
  SubscriptionPlanCode,
  SubscriptionPlanConfig
> = {
  MONTHLY: {
    code: "MONTHLY",
    name: "Monthly Plan",
    tagline: "Flexible month-to-month hospital subscription",
    basePrice: 999,
    durationLabel: "1 month",
    durationMonths: 1,
    bedBookingAddonPrice: 0,
    icuAddonPrice: 299,
    otAddonPrice: 499,
  },
  YEARLY: {
    code: "YEARLY",
    name: "Yearly Plan",
    tagline: "Save ~17% with annual hospital billing",
    basePrice: 9999,
    durationLabel: "1 year",
    durationMonths: 12,
    bedBookingAddonPrice: 0,
    icuAddonPrice: 2999,
    otAddonPrice: 4999,
    badge: "Best Value",
  },
};

export const BED_BOOKING_ADDON_CONFIG: SubscriptionAddonConfig = {
  code: "BED_BOOKING",
  name: "Bed Booking Module",
  description:
    "Included in core plan: inpatient Bed Booking (General, Semi-Private, Private wards), doctor admissions, bed pricing settings, and full IPD billing.",
  monthlyPrice: SUBSCRIPTION_PLANS.MONTHLY.bedBookingAddonPrice,
  yearlyPrice: SUBSCRIPTION_PLANS.YEARLY.bedBookingAddonPrice,
};

export const ICU_ADDON_CONFIG: SubscriptionAddonConfig = {
  code: "ICU",
  name: "ICU Module",
  description:
    "Unlocks ICU wards, Emergency & ICU admissions, normal-bed-to-ICU transfers, ICU bed pricing, and timestamped ICU billing.",
  monthlyPrice: SUBSCRIPTION_PLANS.MONTHLY.icuAddonPrice,
  yearlyPrice: SUBSCRIPTION_PLANS.YEARLY.icuAddonPrice,
};

export const OT_ADDON_CONFIG: SubscriptionAddonConfig = {
  code: "OT",
  name: "Operation Theater (OT) Module",
  description:
    "Unlocks automated OT scheduling with conflict detection, pre-op checklist, exact start/end timestamps, sterilization lock, post-op bed/ICU handoff, and automatic OT billing.",
  monthlyPrice: SUBSCRIPTION_PLANS.MONTHLY.otAddonPrice,
  yearlyPrice: SUBSCRIPTION_PLANS.YEARLY.otAddonPrice,
};

export const SUBSCRIPTION_ADDON_MAP: Record<
  SubscriptionAddonCode,
  SubscriptionAddonConfig
> = {
  BED_BOOKING: BED_BOOKING_ADDON_CONFIG,
  ICU: ICU_ADDON_CONFIG,
  OT: OT_ADDON_CONFIG,
};

export function getBedBookingAddonPrice(planCode: SubscriptionPlanCode): number {
  return SUBSCRIPTION_PLANS[planCode].bedBookingAddonPrice;
}

export function getIcuAddonPrice(planCode: SubscriptionPlanCode): number {
  return SUBSCRIPTION_PLANS[planCode].icuAddonPrice;
}

export function getOtAddonPrice(planCode: SubscriptionPlanCode): number {
  return SUBSCRIPTION_PLANS[planCode].otAddonPrice;
}

export function getAddonPrice(
  planCode: SubscriptionPlanCode,
  addonCode: SubscriptionAddonCode
): number {
  if (addonCode === "BED_BOOKING") return getBedBookingAddonPrice(planCode);
  if (addonCode === "OT") return getOtAddonPrice(planCode);
  return getIcuAddonPrice(planCode);
}

export function calculatePlanTotal(
  planCode: SubscriptionPlanCode,
  options: {
    includeBedBooking?: boolean;
    includeIcu?: boolean;
    includeOt?: boolean;
  } = {}
): number {
  const plan = SUBSCRIPTION_PLANS[planCode];
  return (
    plan.basePrice +
    (options.includeBedBooking ? plan.bedBookingAddonPrice : 0) +
    (options.includeIcu ? plan.icuAddonPrice : 0) +
    (options.includeOt ? plan.otAddonPrice : 0)
  );
}

export function formatSubscriptionPrice(amount: number): string {
  return `${SUBSCRIPTION_CURRENCY_SYMBOL}${amount.toLocaleString("en-IN")}`;
}

export function addPlanDuration(
  startDate: Date,
  planCode: SubscriptionPlanCode
): Date {
  const expires = new Date(startDate);
  if (planCode === "YEARLY") {
    expires.setFullYear(expires.getFullYear() + 1);
  } else {
    expires.setMonth(expires.getMonth() + 1);
  }
  return expires;
}
