import { z } from "zod";

export const ROUTINE_WARD_TYPES = [
  "GENERAL",
  "SEMI_PRIVATE",
  "PRIVATE",
  "ICU",
] as const;

export const EMERGENCY_WARD_TYPES = ["EMERGENCY", "ICU"] as const;

export const EMERGENCY_PRIORITIES = ["CRITICAL", "HIGH"] as const;

export const PATIENT_GENDERS = ["Male", "Female", "Other"] as const;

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

export const quickPatientSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Patient full name must be at least 2 characters")
    .max(100, "Patient full name is too long"),
  phone: z
    .string()
    .trim()
    .min(7, "Enter a valid phone number")
    .max(20, "Phone number is too long")
    .regex(/^[0-9+\-\s()]+$/, "Phone number contains invalid characters"),
  age: z.coerce
    .number()
    .int("Age must be a whole number")
    .min(0, "Enter a valid age (0–130)")
    .max(130, "Enter a valid age (0–130)"),
  gender: z.enum(PATIENT_GENDERS, {
    message: "Select gender (Male, Female, or Other)",
  }),
});

export const createEmergencyBedBookingSchema = z
  .object({
    patientMode: z.enum(["existing", "new"]).default("existing"),
    patientId: z.string().trim().optional().or(z.literal("")),
    newPatient: quickPatientSchema.optional(),
    wardType: z.enum(EMERGENCY_WARD_TYPES, {
      message: "Emergency booking ward must be Emergency or ICU",
    }),
    bedId: z.string().trim().min(1, "Select an available bed"),
    priority: z.enum(EMERGENCY_PRIORITIES, {
      message: "Select priority (Critical or High)",
    }),
    reason: z
      .string()
      .trim()
      .min(2, "Reason for emergency admission is required")
      .max(300, "Reason must be at most 300 characters"),
    notes: z
      .string()
      .trim()
      .max(600, "Notes must be at most 600 characters")
      .optional()
      .or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    if (data.patientMode === "existing" && !data.patientId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["patientId"],
        message: "Select an existing patient or switch to Quick Add New Patient",
      });
    }
    if (data.patientMode === "new" && !data.newPatient) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPatient"],
        message: "Enter new patient details (Name, Phone, Age, Gender)",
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
export type CreateEmergencyBedBookingInput = z.infer<
  typeof createEmergencyBedBookingSchema
>;
export type TransferBedBookingInput = z.infer<typeof transferBedBookingSchema>;
export type BedBookingActionNotesInput = z.infer<
  typeof bedBookingActionNotesSchema
>;
