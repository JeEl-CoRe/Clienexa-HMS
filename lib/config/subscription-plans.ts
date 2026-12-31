export type SubscriptionPlanCode = "MONTHLY" | "YEARLY";
export type SubscriptionAddonCode = "ICU";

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
  icuAddonPrice: number;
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
    description: "General, Semi-Private, and Private inpatient beds",
  },
  {
    code: "BILLING",
    label: "Billing",
    description: "GST invoicing, payments, PDF download, and print",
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
    icuAddonPrice: 299,
  },
  YEARLY: {
    code: "YEARLY",
    name: "Yearly Plan",
    tagline: "Save ~17% with annual hospital billing",
    basePrice: 9999,
    durationLabel: "1 year",
    durationMonths: 12,
    icuAddonPrice: 2999,
    badge: "Best Value",
  },
};

export const ICU_ADDON_CONFIG: SubscriptionAddonConfig = {
  code: "ICU",
  name: "Emergency & ICU Module",
  description:
    "Unlocks the Emergency & ICU workflow (manual ICU admission + normal-bed-to-ICU transfer), ICU bed pricing, and ICU GST billing.",
  monthlyPrice: SUBSCRIPTION_PLANS.MONTHLY.icuAddonPrice,
  yearlyPrice: SUBSCRIPTION_PLANS.YEARLY.icuAddonPrice,
};

export function getIcuAddonPrice(planCode: SubscriptionPlanCode): number {
  return SUBSCRIPTION_PLANS[planCode].icuAddonPrice;
}

export function calculatePlanTotal(
  planCode: SubscriptionPlanCode,
  includeIcu: boolean
): number {
  const plan = SUBSCRIPTION_PLANS[planCode];
  return plan.basePrice + (includeIcu ? plan.icuAddonPrice : 0);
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
