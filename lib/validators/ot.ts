import { z } from "zod";

export const OT_URGENCIES = ["PLANNED", "EMERGENCY"] as const;

export const createDoctorOtRequestSchema = z.object({
  patientId: z.string().trim().min(1, "Select a patient"),
  procedureName: z
    .string()
    .trim()
    .min(2, "Enter the surgery / procedure name")
    .max(160, "Procedure name is too long"),
  urgency: z.enum(OT_URGENCIES).default("PLANNED"),
  estimatedMinutes: z.coerce
    .number()
    .int("Duration must be a whole number of minutes")
    .min(15, "Minimum OT duration is 15 minutes")
    .max(720, "Maximum OT duration is 720 minutes")
    .default(60),
  preferredStart: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine(
      (v) => !v || !Number.isNaN(Date.parse(v)),
      "Invalid preferred surgery date/time"
    ),
  preOpNotes: z
    .string()
    .trim()
    .max(600, "Pre-op notes must be at most 600 characters")
    .optional()
    .or(z.literal("")),
  appointmentId: z.string().trim().optional().or(z.literal("")),
  sourceBedBookingId: z.string().trim().optional().or(z.literal("")),
  surgeonFee: z.coerce
    .number()
    .int()
    .min(0, "Surgeon fee cannot be negative")
    .max(5000000)
    .optional(),
  anesthetistFee: z.coerce
    .number()
    .int()
    .min(0, "Anesthetist fee cannot be negative")
    .max(5000000)
    .optional(),
});

export const createReceptionistOtBookingSchema = z.object({
  patientId: z.string().trim().min(1, "Select a patient"),
  doctorId: z.string().trim().min(1, "Select the lead surgeon"),
  otRoomId: z.string().trim().min(1, "Select an Operation Theater room"),
  procedureName: z
    .string()
    .trim()
    .min(2, "Enter the surgery / procedure name")
    .max(160, "Procedure name is too long"),
  urgency: z.enum(OT_URGENCIES).default("PLANNED"),
  scheduledStart: z
    .string()
    .trim()
    .min(1, "Select surgery start date & time")
    .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid start date/time"),
  estimatedMinutes: z.coerce
    .number()
    .int()
    .min(15, "Minimum OT duration is 15 minutes")
    .max(720, "Maximum OT duration is 720 minutes")
    .default(60),
  anesthetistName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .or(z.literal("")),
  otTeamNotes: z.string().trim().max(400).optional().or(z.literal("")),
  preOpNotes: z.string().trim().max(600).optional().or(z.literal("")),
  postOpBedId: z.string().trim().optional().or(z.literal("")),
  otRoomFee: z.coerce.number().int().min(0).max(5000000).optional(),
  surgeonFee: z.coerce.number().int().min(0).max(5000000).optional(),
  anesthetistFee: z.coerce.number().int().min(0).max(5000000).optional(),
});

export const otBookingActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SCHEDULE"),
    otRoomId: z.string().trim().min(1, "Select an OT room"),
    scheduledStart: z
      .string()
      .trim()
      .min(1, "Select start date & time")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid start date/time"),
    estimatedMinutes: z.coerce.number().int().min(15).max(720).default(60),
    anesthetistName: z.string().trim().max(120).optional().or(z.literal("")),
    otTeamNotes: z.string().trim().max(400).optional().or(z.literal("")),
    postOpBedId: z.string().trim().optional().or(z.literal("")),
    otRoomFee: z.coerce.number().int().min(0).max(5000000).optional(),
    surgeonFee: z.coerce.number().int().min(0).max(5000000).optional(),
    anesthetistFee: z.coerce.number().int().min(0).max(5000000).optional(),
  }),
  z.object({
    action: z.literal("CHECKLIST"),
    preOpVitalsChecked: z.boolean(),
    preOpConsentSigned: z.boolean(),
    preOpMedsReady: z.boolean(),
  }),
  z.object({
    action: z.literal("START"),
    notes: z.string().trim().max(400).optional().or(z.literal("")),
  }),
  z.object({
    action: z.literal("COMPLETE"),
    operativeNotes: z.string().trim().max(2000).optional().or(z.literal("")),
    otRoomFee: z.coerce.number().int().min(0).max(5000000).optional(),
    surgeonFee: z.coerce.number().int().min(0).max(5000000).optional(),
    anesthetistFee: z.coerce.number().int().min(0).max(5000000).optional(),
  }),
  z.object({
    action: z.literal("CANCEL"),
    cancelReason: z.string().trim().max(400).optional().or(z.literal("")),
  }),
]);

export const doctorCompleteOtSchema = z.object({
  operativeNotes: z.string().trim().max(2000).optional().or(z.literal("")),
  surgeonFee: z.coerce.number().int().min(0).max(5000000).optional(),
  anesthetistFee: z.coerce.number().int().min(0).max(5000000).optional(),
});

export const updateOtRoomSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  baseRate: z.coerce.number().int().min(0).max(5000000).optional(),
  sterilizationMinutes: z.coerce.number().int().min(10).max(240).optional(),
  status: z.enum(["AVAILABLE", "MAINTENANCE"]).optional(),
});

export type CreateDoctorOtRequestInput = z.infer<
  typeof createDoctorOtRequestSchema
>;
export type CreateReceptionistOtBookingInput = z.infer<
  typeof createReceptionistOtBookingSchema
>;
export type OtBookingActionInput = z.infer<typeof otBookingActionSchema>;
export type DoctorCompleteOtInput = z.infer<typeof doctorCompleteOtSchema>;
export type UpdateOtRoomInput = z.infer<typeof updateOtRoomSchema>;
