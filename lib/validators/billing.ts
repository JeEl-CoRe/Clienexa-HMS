import { z } from "zod";
import { BILL_CHARGE_CATEGORIES } from "@/lib/billing/calculations";

export const PAYMENT_MODES = ["CASH", "UPI", "CARD", "INSURANCE"] as const;
export const DISCOUNT_TYPES = ["FLAT", "PERCENT"] as const;

export const updateBillSettingsSchema = z.object({
  hospitalName: z.string().trim().min(2, "Hospital name is required").max(160),
  address: z.string().trim().min(5, "Hospital address is required").max(400),
  phone: z.string().trim().min(5, "Phone number is required").max(40),
  email: z.string().trim().email("Enter a valid email").max(160).optional().or(z.literal("")),
  regNo: z.string().trim().max(80).optional().or(z.literal("")),
  gstin: z.string().trim().max(30).optional().or(z.literal("")),
  billPrefix: z
    .string()
    .trim()
    .min(1, "Prefix is required")
    .max(12, "Prefix max 12 characters")
    .regex(/^[A-Za-z0-9-]+$/, "Use only letters, numbers, and hyphen"),
  bankName: z.string().trim().max(120).optional().or(z.literal("")),
  bankAccountName: z.string().trim().max(120).optional().or(z.literal("")),
  bankAccountNo: z.string().trim().max(60).optional().or(z.literal("")),
  bankIfsc: z.string().trim().max(30).optional().or(z.literal("")),
  upiId: z.string().trim().max(120).optional().or(z.literal("")),
  terms: z.string().trim().max(2000).optional().or(z.literal("")),
  footerNote: z.string().trim().max(400).optional().or(z.literal("")),
  nursingRatePerDay: z.coerce.number().int().min(0).max(500000),
  defaultOtRate: z.coerce.number().int().min(0).max(5000000),
  defaultLabRate: z.coerce.number().int().min(0).max(500000),
  defaultConsultationFee: z.coerce.number().int().min(0).max(500000),
  defaultCosmeticRate: z.coerce.number().int().min(0).max(10000000),
  defaultMedicinePrice: z.coerce.number().int().min(0).max(500000),
  roomGstThreshold: z.coerce.number().int().min(0).max(500000),
  consultationGstRate: z.coerce.number().min(0).max(100),
  testsGstRate: z.coerce.number().min(0).max(100),
  nursingGstRate: z.coerce.number().min(0).max(100),
  otGstRate: z.coerce.number().min(0).max(100),
  icuRoomGstRate: z.coerce.number().min(0).max(100),
  standardRoomGstOverThresholdRate: z.coerce.number().min(0).max(100),
  inpatientPharmacyGstRate: z.coerce.number().min(0).max(100),
  outpatientMedicineGstDefaultRate: z.coerce.number().min(0).max(100),
  cosmeticGstRate: z.coerce.number().min(0).max(100),
});

export const createBillSchema = z
  .object({
    bedBookingId: z.string().trim().optional().or(z.literal("")),
    patientId: z.string().trim().optional().or(z.literal("")),
    isOutpatientSale: z.boolean().optional().default(false),
    notes: z.string().trim().max(600).optional().or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    if (!data.bedBookingId && !data.patientId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bedBookingId"],
        message: "Select an admitted patient or an outpatient.",
      });
    }
  });

export const updateBillSchema = z.object({
  discountType: z.enum(DISCOUNT_TYPES).optional(),
  discountValue: z.coerce.number().min(0).max(10000000).optional(),
  notes: z.string().trim().max(800).optional().or(z.literal("")),
});

export const addBillItemSchema = z.object({
  category: z.enum(BILL_CHARGE_CATEGORIES),
  code: z.string().trim().max(24).optional().or(z.literal("")),
  itemDate: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Invalid item date"),
  particulars: z.string().trim().min(2, "Particulars are required").max(220),
  rate: z.coerce.number().min(0, "Rate cannot be negative").max(10000000),
  qty: z.coerce.number().gt(0, "Quantity must be greater than 0").max(10000),
  gstRate: z.coerce.number().min(0).max(100).optional(),
  isOutpatientMedicine: z.boolean().optional().default(false),
  alreadyPaidAtPharmacy: z.boolean().optional().default(false),
  pharmacyPaymentMode: z.enum(PAYMENT_MODES).optional().default("CASH"),
});

export const updateBillItemSchema = z.object({
  category: z.enum(BILL_CHARGE_CATEGORIES).optional(),
  code: z.string().trim().max(24).optional(),
  itemDate: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Invalid item date"),
  particulars: z.string().trim().min(2).max(220).optional(),
  rate: z.coerce.number().min(0).max(10000000).optional(),
  qty: z.coerce.number().gt(0).max(10000).optional(),
  gstRate: z.coerce.number().min(0).max(100).optional(),
  isOutpatientMedicine: z.boolean().optional(),
});

export const addPaymentSchema = z.object({
  amount: z.coerce.number().gt(0, "Payment amount must be greater than 0").max(100000000),
  mode: z.enum(PAYMENT_MODES),
  isAdvance: z.boolean().optional().default(false),
  referenceNo: z.string().trim().max(100).optional().or(z.literal("")),
  notes: z.string().trim().max(300).optional().or(z.literal("")),
  paidAt: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Invalid payment date"),
});

export const finalizeBillSchema = z.object({
  dischargeDate: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Invalid discharge date/time"),
  notes: z.string().trim().max(800).optional().or(z.literal("")),
});

export const cancelBillSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Provide a cancellation reason (at least 3 characters)")
    .max(400, "Reason must be at most 400 characters"),
});

export type UpdateBillSettingsInput = z.infer<typeof updateBillSettingsSchema>;
export type CreateBillInput = z.infer<typeof createBillSchema>;
export type UpdateBillInput = z.infer<typeof updateBillSchema>;
export type AddBillItemInput = z.infer<typeof addBillItemSchema>;
export type UpdateBillItemInput = z.infer<typeof updateBillItemSchema>;
export type AddPaymentInput = z.infer<typeof addPaymentSchema>;
export type FinalizeBillInput = z.infer<typeof finalizeBillSchema>;
export type CancelBillInput = z.infer<typeof cancelBillSchema>;
