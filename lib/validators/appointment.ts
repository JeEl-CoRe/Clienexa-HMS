import { z } from "zod";

export const createAppointmentSchema = z.object({
  type: z.literal("DOCTOR", {
    message:
      "Patients can only book doctor appointments. Hospital bed bookings are handled by Receptionists and Doctors.",
  }),
  hospitalId: z.string().trim().min(1, "Hospital ID is required"),
  doctorId: z.string().trim().min(1, "Select a doctor for a doctor appointment"),
  scheduledAt: z
    .string()
    .trim()
    .min(1, "Preferred date and time is required")
    .refine((val) => !Number.isNaN(Date.parse(val)), "Invalid date/time format"),
  reason: z
    .string()
    .trim()
    .max(300, "Reason must be at most 300 characters")
    .optional()
    .or(z.literal("")),
  notes: z
    .string()
    .trim()
    .max(400, "Notes must be at most 400 characters")
    .optional()
    .or(z.literal("")),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
