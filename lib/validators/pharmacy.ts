import { z } from "zod";

export const PHARMACY_PAYMENT_STATUSES = ["PAID", "PARTIAL", "DUE"] as const;
export const PHARMACY_PAYMENT_MODES = [
  "CASH",
  "UPI",
  "CARD",
  "INSURANCE",
] as const;

export const toggleOutOfStockSchema = z.object({
  isOutOfStock: z.boolean(),
});

export const dispenseOrderSchema = z.object({
  itemUnitPrices: z
    .array(
      z.object({
        itemId: z.string().trim().min(1),
        unitPrice: z.coerce.number().min(0).max(1000000),
      })
    )
    .optional()
    .default([]),
  orderTotalOverride: z.coerce.number().min(0).max(10000000).optional(),
  paymentStatus: z.enum(PHARMACY_PAYMENT_STATUSES).optional().default("PAID"),
  paidAmount: z.coerce.number().min(0).max(10000000).optional(),
  paymentMode: z.enum(PHARMACY_PAYMENT_MODES).optional().default("CASH"),
  paymentRef: z.string().trim().max(100).optional().or(z.literal("")),
});

export const settlePharmacyPaymentSchema = z.object({
  paymentStatus: z.enum(PHARMACY_PAYMENT_STATUSES),
  paidAmount: z.coerce.number().min(0).max(10000000).optional(),
  paymentMode: z.enum(PHARMACY_PAYMENT_MODES).optional().default("CASH"),
  paymentRef: z.string().trim().max(100).optional().or(z.literal("")),
});

export type ToggleOutOfStockInput = z.infer<typeof toggleOutOfStockSchema>;
export type DispenseOrderInput = z.infer<typeof dispenseOrderSchema>;
export type SettlePharmacyPaymentInput = z.infer<
  typeof settlePharmacyPaymentSchema
>;
