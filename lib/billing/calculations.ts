export const BILL_CHARGE_CATEGORIES = [
  "BED",
  "NURSING",
  "DOCTOR_FEE",
  "OT",
  "LAB",
  "PHARMACY",
  "COSMETIC",
  "OTHER",
] as const;

export type BillChargeCategoryType = (typeof BILL_CHARGE_CATEGORIES)[number];

export interface BillCategoryMeta {
  category: BillChargeCategoryType;
  code: string;
  label: string;
  shortLabel: string;
}

export const BILL_CATEGORY_ORDER: readonly BillCategoryMeta[] = [
  { category: "BED", code: "BED", label: "Room & Bed Charges", shortLabel: "Bed / Room" },
  { category: "NURSING", code: "NUR", label: "Nursing Charges", shortLabel: "Nursing" },
  { category: "DOCTOR_FEE", code: "DOC", label: "Doctor Consultation & Visits", shortLabel: "Doctor Fee" },
  { category: "OT", code: "OT", label: "Operation Theatre (OT)", shortLabel: "OT" },
  { category: "LAB", code: "LAB", label: "Laboratory & Diagnostic Tests", shortLabel: "Lab / Tests" },
  { category: "PHARMACY", code: "PHR", label: "Pharmacy & Consumables", shortLabel: "Pharmacy" },
  { category: "COSMETIC", code: "COS", label: "Cosmetic Surgery (Non-Medical)", shortLabel: "Cosmetic" },
  { category: "OTHER", code: "OTH", label: "Other Charges", shortLabel: "Other" },
] as const;

export const BILL_CATEGORY_MAP: Record<BillChargeCategoryType, BillCategoryMeta> = {
  BED: BILL_CATEGORY_ORDER[0],
  NURSING: BILL_CATEGORY_ORDER[1],
  DOCTOR_FEE: BILL_CATEGORY_ORDER[2],
  OT: BILL_CATEGORY_ORDER[3],
  LAB: BILL_CATEGORY_ORDER[4],
  PHARMACY: BILL_CATEGORY_ORDER[5],
  COSMETIC: BILL_CATEGORY_ORDER[6],
  OTHER: BILL_CATEGORY_ORDER[7],
};

export interface GstRatesConfig {
  roomGstThreshold: number;
  consultationGstRate: number;
  testsGstRate: number;
  nursingGstRate: number;
  otGstRate: number;
  icuRoomGstRate: number;
  standardRoomGstOverThresholdRate: number;
  inpatientPharmacyGstRate: number;
  outpatientMedicineGstDefaultRate: number;
  cosmeticGstRate: number;
}

export const DEFAULT_GST_RATES: GstRatesConfig = {
  roomGstThreshold: 5000,
  consultationGstRate: 0,
  testsGstRate: 0,
  nursingGstRate: 0,
  otGstRate: 0,
  icuRoomGstRate: 0,
  standardRoomGstOverThresholdRate: 5,
  inpatientPharmacyGstRate: 0,
  outpatientMedicineGstDefaultRate: 5,
  cosmeticGstRate: 18,
};

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatInr(value: number): string {
  return `₹${round2(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInrAscii(value: number): string {
  return `Rs. ${round2(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const ICU_BILLING_TERM_REGEX =
  /\b(ICU|ICCU|CCU|NICU|PICU|INTENSIVE\s+CARE)\b/i;

export function containsIcuBillingTerm(
  value: string | null | undefined
): boolean {
  if (!value) return false;
  return ICU_BILLING_TERM_REGEX.test(value);
}

export function isIcuLikeWard(wardTypeOrLabel: string): boolean {
  const upper = wardTypeOrLabel.toUpperCase();
  return (
    upper.includes("ICU") ||
    upper.includes("CCU") ||
    upper.includes("ICCU") ||
    upper.includes("NICU") ||
    upper.includes("PICU") ||
    upper.includes("INTENSIVE CARE")
  );
}

/**
 * Computes default GST% for a line item using hospital's editable GST settings:
 * - Consultation, Tests/Lab, Nursing, OT: 0%
 * - ICU / CCU / ICCU / NICU rooms: 0%
 * - Other rooms <= ₹5,000/day (editable threshold): 0%
 * - Other rooms > ₹5,000/day: 5% on FULL room rent
 * - Inpatient medicines & consumables: 0%
 * - Outpatient / retail medicines: editable default (0% or 5%)
 * - Cosmetic surgery (non-medical): 18%
 */
export function resolveDefaultGstRate(params: {
  category: BillChargeCategoryType;
  rate: number;
  wardTypeOrLabel?: string | null;
  isOutpatientMedicine?: boolean;
  config: GstRatesConfig;
}): number {
  const { category, rate, wardTypeOrLabel, isOutpatientMedicine, config } = params;

  switch (category) {
    case "DOCTOR_FEE":
      return round2(config.consultationGstRate);
    case "LAB":
      return round2(config.testsGstRate);
    case "NURSING":
      return round2(config.nursingGstRate);
    case "OT":
      return round2(config.otGstRate);
    case "BED":
      if (wardTypeOrLabel && isIcuLikeWard(wardTypeOrLabel)) {
        return round2(config.icuRoomGstRate);
      }
      if (rate > config.roomGstThreshold) {
        return round2(config.standardRoomGstOverThresholdRate);
      }
      return 0;
    case "PHARMACY":
      return isOutpatientMedicine
        ? round2(config.outpatientMedicineGstDefaultRate)
        : round2(config.inpatientPharmacyGstRate);
    case "COSMETIC":
      return round2(config.cosmeticGstRate);
    case "OTHER":
      return 0;
  }
}

export interface ComputedLineAmounts {
  taxableAmount: number;
  gstRate: number;
  cgstRate: number;
  sgstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
}

export function computeLineAmounts(
  rate: number,
  qty: number,
  gstRate: number
): ComputedLineAmounts {
  const safeRate = Math.max(0, round2(rate));
  const safeQty = Math.max(0, round2(qty));
  const safeGst = Math.max(0, Math.min(100, round2(gstRate)));
  const taxableAmount = round2(safeRate * safeQty);
  const cgstRate = round2(safeGst / 2);
  const sgstRate = round2(safeGst / 2);
  const cgstAmount = round2((taxableAmount * cgstRate) / 100);
  const sgstAmount = round2((taxableAmount * sgstRate) / 100);
  const totalAmount = round2(taxableAmount + cgstAmount + sgstAmount);
  return {
    taxableAmount,
    gstRate: safeGst,
    cgstRate,
    sgstRate,
    cgstAmount,
    sgstAmount,
    totalAmount,
  };
}

export interface BillTotalsResult {
  subtotalAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  gstTotal: number;
  roundOffAmount: number;
  grandTotal: number;
  advancePaid: number;
  paidAmount: number;
  balanceAmount: number;
}

/**
 * Computes bill-level totals proportionally scaling CGST/SGST when a bill-wide discount is applied.
 */
export function computeBillTotals(params: {
  items: Array<{
    taxableAmount: number;
    cgstAmount: number;
    sgstAmount: number;
  }>;
  discountType: "FLAT" | "PERCENT";
  discountValue: number;
  payments: Array<{ amount: number; isAdvance: boolean }>;
}): BillTotalsResult {
  const subtotalAmount = round2(
    params.items.reduce((sum, i) => sum + i.taxableAmount, 0)
  );
  const rawCgst = round2(params.items.reduce((sum, i) => sum + i.cgstAmount, 0));
  const rawSgst = round2(params.items.reduce((sum, i) => sum + i.sgstAmount, 0));

  const discountAmount =
    subtotalAmount <= 0
      ? 0
      : params.discountType === "PERCENT"
        ? round2(
            Math.min(
              subtotalAmount,
              (subtotalAmount * Math.max(0, Math.min(100, params.discountValue))) / 100
            )
          )
        : round2(Math.min(subtotalAmount, Math.max(0, params.discountValue)));

  const taxableAmount = round2(Math.max(0, subtotalAmount - discountAmount));
  const ratio = subtotalAmount > 0 ? taxableAmount / subtotalAmount : 0;

  const cgstTotal = round2(rawCgst * ratio);
  const sgstTotal = round2(rawSgst * ratio);
  const gstTotal = round2(cgstTotal + sgstTotal);

  const exactGrand = round2(taxableAmount + gstTotal);
  const roundedGrand = Math.round(exactGrand);
  const roundOffAmount = round2(roundedGrand - exactGrand);
  const grandTotal = roundedGrand;

  const advancePaid = round2(
    params.payments
      .filter((p) => p.isAdvance)
      .reduce((sum, p) => sum + p.amount, 0)
  );
  const paidAmount = round2(
    params.payments.reduce((sum, p) => sum + p.amount, 0)
  );
  const balanceAmount = round2(grandTotal - paidAmount);

  return {
    subtotalAmount,
    discountAmount,
    taxableAmount,
    cgstTotal,
    sgstTotal,
    gstTotal,
    roundOffAmount,
    grandTotal,
    advancePaid,
    paidAmount,
    balanceAmount,
  };
}

const HOSPITAL_TIMEZONE_OFFSET_MS = 5.5 * 60 * 60 * 1000; // Asia/Kolkata (IST, UTC+05:30)

/**
 * Returns YYYY-MM-DD in hospital local time (IST, UTC+05:30).
 */
export function getHospitalDateKey(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + HOSPITAL_TIMEZONE_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function toHospitalCalendarDayNumber(date: Date): number {
  const shifted = new Date(date.getTime() + HOSPITAL_TIMEZONE_OFFSET_MS);
  return Math.floor(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate()
    ) /
      (1000 * 60 * 60 * 24)
  );
}

/**
 * Calendar-day difference in hospital local time (IST), minimum 0.
 * Used for TRANSFERRED bed segments so a multi-day transfer does not double-bill the transfer day.
 */
export function computeCalendarDayDiff(
  startDate: Date,
  endDate: Date = new Date()
): number {
  const startDay = toHospitalCalendarDayNumber(startDate);
  const endDay = toHospitalCalendarDayNumber(endDate);
  return Math.max(0, endDay - startDay);
}

/**
 * Formats an exact hospital timestamp (IST) including seconds for ICU / transfer audit lines.
 */
export function formatHospitalDateTimeWithSeconds(date: Date): string {
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });
}

/**
 * Calendar-day hospital stay counter (IST):
 * - Admission day immediately counts as Day 1 (1 day charged as soon as bed is allotted).
 * - Crossing midnight into the 2nd calendar day immediately counts as Day 2 (2 days charged).
 */
export function computeStayDays(
  admissionDate: Date,
  endDate: Date = new Date()
): number {
  const startDay = toHospitalCalendarDayNumber(admissionDate);
  const endDay = toHospitalCalendarDayNumber(endDate);
  return Math.max(1, endDay - startDay + 1);
}
