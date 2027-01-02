import { z } from "zod";
import { BED_CATEGORY_TYPES } from "@/lib/beds";
import { PHONE_10_DIGIT_REGEX, PHONE_VALIDATION_MESSAGE } from "@/lib/phone";

export const bedCategoryInputSchema = z.object({
  type: z.enum(BED_CATEGORY_TYPES),
  ward: z.string().trim().max(80).optional().or(z.literal("")),
  totalCount: z.coerce
    .number()
    .int("Bed count must be a whole number")
    .min(0, "Bed count cannot be negative")
    .max(5000, "Bed count cannot exceed 5,000 per category"),
  pricePerDay: z.coerce
    .number()
    .int("Price must be a whole number")
    .min(0, "Price cannot be negative")
    .max(500000, "Price exceeds maximum allowed"),
});

export const connectHospitalSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, "Hospital name must be at least 3 characters")
      .max(120, "Hospital name is too long"),
    submittedByName: z
      .string()
      .trim()
      .min(2, "Lead doctor / applicant name is required")
      .max(100, "Applicant name is too long"),
    submittedByEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid applicant email address")
      .max(254),
    licenseNumber: z
      .string()
      .trim()
      .min(4, "Medical / hospital registration license number is required")
      .max(80, "License number is too long"),
    phone: z
      .string()
      .trim()
      .regex(PHONE_10_DIGIT_REGEX, PHONE_VALIDATION_MESSAGE),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid contact email")
      .optional()
      .or(z.literal("")),
    description: z
      .string()
      .trim()
      .max(500, "Description must be at most 500 characters")
      .optional()
      .or(z.literal("")),
    specialties: z
      .array(z.string().trim().min(2).max(60))
      .min(1, "Add at least one medical specialty")
      .max(15, "Too many specialties"),
    addressLine: z
      .string()
      .trim()
      .min(3, "Street / building address is required")
      .max(160),
    area: z.string().trim().min(2, "Area / locality is required").max(100),
    city: z.string().trim().min(2, "City is required").max(80),
    state: z.string().trim().min(2, "State is required").max(80),
    postalCode: z
      .string()
      .trim()
      .min(3, "Postal / PIN code is required")
      .max(20),
    latitude: z
      .union([z.coerce.number().min(-90).max(90), z.literal(""), z.null()])
      .optional()
      .transform((v) =>
        typeof v === "number" && Number.isFinite(v) ? v : undefined
      ),
    longitude: z
      .union([z.coerce.number().min(-180).max(180), z.literal(""), z.null()])
      .optional()
      .transform((v) =>
        typeof v === "number" && Number.isFinite(v) ? v : undefined
      ),
    beds: z
      .array(bedCategoryInputSchema)
      .min(0)
      .max(5, "Only the 5 standard bed categories are allowed"),
    otRoomCount: z.coerce
      .number()
      .int("OT room count must be a whole number")
      .min(0, "OT room count cannot be negative")
      .max(50, "OT room count cannot exceed 50")
      .optional()
      .default(0),
    otBaseRate: z.coerce
      .number()
      .int("OT rate must be a whole number")
      .min(0, "OT rate cannot be negative")
      .max(5000000, "OT rate exceeds maximum allowed")
      .optional()
      .default(15000),
    otSterilizationMinutes: z.coerce
      .number()
      .int("Sterilization duration must be a whole number")
      .min(10, "Minimum sterilization buffer is 10 minutes")
      .max(240, "Maximum sterilization buffer is 240 minutes")
      .optional()
      .default(30),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined;
    const hasLng = data.longitude !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["latitude"],
        message:
          "Provide both latitude and longitude when entering coordinates manually",
      });
    }

    const seenTypes = new Set<string>();

    for (let i = 0; i < data.beds.length; i++) {
      const cat = data.beds[i];
      if (seenTypes.has(cat.type)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beds", i, "type"],
          message: `Duplicate bed category "${cat.type}"`,
        });
      }
      seenTypes.add(cat.type);
    }
  });

export type ConnectHospitalInput = z.infer<typeof connectHospitalSchema>;
