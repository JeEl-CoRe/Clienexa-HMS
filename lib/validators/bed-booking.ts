import { z } from "zod";

export const ROUTINE_WARD_TYPES = [
  "GENERAL",
  "SEMI_PRIVATE",
  "PRIVATE",
  "ICU",
] as const;

export const createRoutineBedBookingSchema = z
  .object({
    patientId: z.string().trim().min(1, "Select a patient"),
    wardType: z.enum(ROUTINE_WARD_TYPES, {
      message:
        "Routine admission ward must be General, Semi-Private, Private, or ICU",
    }),
    bedId: z.string().trim().min(1, "Select an available bed number"),
    doctorId: z.string().trim().min(1, "Select an attending doctor"),
    admissionDate: z
      .string()
      .trim()
      .min(1, "Admission date is required")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid admission date"),
    expectedDischargeDate: z
      .string()
      .trim()
      .min(1, "Expected discharge date is required")
      .refine(
        (v) => !Number.isNaN(Date.parse(v)),
        "Invalid expected discharge date"
      ),
    reason: z
      .string()
      .trim()
      .min(2, "Reason for admission is required")
      .max(300, "Reason must be at most 300 characters"),
    notes: z
      .string()
      .trim()
      .max(600, "Notes must be at most 600 characters")
      .optional()
      .or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    const adm = new Date(data.admissionDate).getTime();
    const dis = new Date(data.expectedDischargeDate).getTime();
    if (Number.isFinite(adm) && Number.isFinite(dis) && dis < adm) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expectedDischargeDate"],
        message: "Expected discharge date cannot be before admission date",
      });
    }
  });

export const transferBedBookingSchema = z.object({
  targetBedId: z.string().trim().min(1, "Select a target available bed"),
  notes: z
    .string()
    .trim()
    .max(400, "Notes must be at most 400 characters")
    .optional()
    .or(z.literal("")),
});

export const bedBookingActionNotesSchema = z.object({
  notes: z
    .string()
    .trim()
    .max(400, "Notes must be at most 400 characters")
    .optional()
    .or(z.literal("")),
});

export type CreateRoutineBedBookingInput = z.infer<
  typeof createRoutineBedBookingSchema
>;
export type TransferBedBookingInput = z.infer<typeof transferBedBookingSchema>;
export type BedBookingActionNotesInput = z.infer<
  typeof bedBookingActionNotesSchema
>;
