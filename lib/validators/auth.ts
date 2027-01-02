import { z } from "zod";
import { PHONE_10_DIGIT_REGEX, PHONE_VALIDATION_MESSAGE } from "@/lib/phone";

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/[a-z]/, "Password must include a lowercase letter")
  .regex(/[0-9]/, "Password must include a number")
  .regex(/[^A-Za-z0-9]/, "Password must include a special character");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(254, "Email is too long");

const INTERNAL_USERNAME_REGEX = /^\/me\.[a-z0-9._-]{2,40}$/;

export const loginIdentifierSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, "Enter a valid email address")
  .max(254, "Identifier is too long")
  .refine(
    (val) =>
      INTERNAL_USERNAME_REGEX.test(val) || emailSchema.safeParse(val).success,
    "Enter a valid email address"
  );

export const loginSchema = z.object({
  email: loginIdentifierSchema,
  password: z.string().min(1, "Password is required").max(128),
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(100, "Full name is too long"),
    email: emailSchema,
    phone: z
      .string()
      .trim()
      .refine(
        (val) => val === "" || PHONE_10_DIGIT_REGEX.test(val),
        PHONE_VALIDATION_MESSAGE
      )
      .optional()
      .or(z.literal("")),
    password: passwordSchema,
    role: z
      .enum(["PATIENT", "DOCTOR", "RECEPTIONIST", "PHARMACY", "HOSPITAL", "STAFF"])
      .default("PATIENT"),
    hospitalName: z.string().trim().max(150).optional().or(z.literal("")),
    address: z.string().trim().max(300).optional().or(z.literal("")),
    inviteCode: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase())
      .optional()
      .or(z.literal("")),
    specialization: z.string().trim().max(100).optional().or(z.literal("")),
    qualification: z.string().trim().max(120).optional().or(z.literal("")),
    licenseNumber: z.string().trim().max(80).optional().or(z.literal("")),
    consultationFee: z.coerce.number().int().min(0).max(100000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === "HOSPITAL") {
      if (!data.hospitalName || data.hospitalName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["hospitalName"],
          message: "Hospital name must be at least 2 characters",
        });
      }
      if (!data.phone || !PHONE_10_DIGIT_REGEX.test(data.phone)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phone"],
          message: PHONE_VALIDATION_MESSAGE,
        });
      }
      if (!data.address || data.address.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["address"],
          message: "Hospital address must be at least 5 characters",
        });
      }
      return;
    }

    if (data.role !== "PATIENT" && !data.inviteCode) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["inviteCode"],
        message: "A hospital code is required for staff registration",
      });
    }

    if (data.role === "DOCTOR") {
      if (!data.specialization) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["specialization"],
          message: "Specialization is required for doctor registration",
        });
      }
      if (!data.qualification) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["qualification"],
          message: "Qualification is required for doctor registration",
        });
      }
      if (!data.licenseNumber) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["licenseNumber"],
          message: "Medical license number is required for doctor registration",
        });
      }
    }
  });

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Invalid reset token"),
  password: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
