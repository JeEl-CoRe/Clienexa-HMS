import { z } from "zod";

export const generateInviteCodeSchema = z.object({
  role: z.enum(["DOCTOR", "RECEPTIONIST", "PHARMACY"]),
});

export const toggleStaffActiveSchema = z.object({
  isActive: z.boolean(),
});

export const hospitalWardTypeSchema = z.enum([
  "GENERAL",
  "SEMI_PRIVATE",
  "PRIVATE",
  "EMERGENCY",
  "ICU",
]);

export const hospitalBedStatusSchema = z.enum([
  "AVAILABLE",
  "OCCUPIED",
  "MAINTENANCE",
]);

export const addHospitalBedSchema = z.object({
  wardType: hospitalWardTypeSchema,
  wardLabel: z.string().trim().min(2).max(80).optional(),
  bedNumber: z
    .string()
    .trim()
    .min(1, "Bed number is required")
    .max(30, "Bed number is too long")
    .transform((v) => v.toUpperCase()),
  pricePerDay: z.coerce
    .number()
    .int()
    .min(0, "Price must be 0 or greater")
    .max(500000, "Price is too high"),
});

export const updateHospitalBedSchema = z.object({
  id: z.string().trim().min(1),
  wardType: hospitalWardTypeSchema.optional(),
  wardLabel: z.string().trim().min(2).max(80).optional(),
  bedNumber: z
    .string()
    .trim()
    .min(1)
    .max(30)
    .transform((v) => v.toUpperCase())
    .optional(),
  pricePerDay: z.coerce.number().int().min(0).max(500000).optional(),
  status: hospitalBedStatusSchema.optional(),
});

export const updateWardPriceSchema = z.object({
  wardType: hospitalWardTypeSchema,
  wardLabel: z.string().trim().min(2).max(80).optional(),
  pricePerDay: z.coerce.number().int().min(0).max(500000),
});

export type GenerateInviteCodeInput = z.infer<typeof generateInviteCodeSchema>;
export type AddHospitalBedInput = z.infer<typeof addHospitalBedSchema>;
export type UpdateHospitalBedInput = z.infer<typeof updateHospitalBedSchema>;
export type UpdateWardPriceInput = z.infer<typeof updateWardPriceSchema>;
