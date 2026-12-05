import { z } from "zod";
import { AppError } from "@/lib/errors";
import { tryNormalizeIndianPhone } from "@/lib/validators/common";

export const FULL_NAME_REGEX = /^[A-Za-z\s.'-]+$/;
export const PIN_CODE_REGEX = /^[1-9][0-9]{5}$/;
export const DOB_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

// Phase 1: Full Name
export const fullNameSchema = z
  .string()
  .trim()
  .min(2, "Full name must be at least 2 characters")
  .max(60, "Full name must be at most 60 characters")
  .regex(
    FULL_NAME_REGEX,
    "Full name may only contain letters, spaces, periods, apostrophes, and hyphens",
  )
  .refine((val) => /[A-Za-z]/.test(val), {
    message: "Full name must contain at least one letter",
  });

export function extractFirstName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) {
    return "";
  }
  return trimmed.split(/\s+/)[0] ?? "";
}

// Phase 2: Email & Auth Provider
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address" }));

export const AUTH_PROVIDERS = ["email", "google"] as const;
export const authProviderSchema = z.enum(AUTH_PROVIDERS);
export type AuthProvider = z.infer<typeof authProviderSchema>;

// Phase 3: Indian Mobile (+91)
export const indianMobileSchema = z.string().transform((val, ctx) => {
  const normalized = tryNormalizeIndianPhone(val);
  if (!normalized) {
    ctx.addIssue({
      code: "custom",
      message: "Enter a valid 10-digit Indian mobile number (+91)",
    });
    return z.NEVER;
  }
  return normalized;
});

// Phase 4: Permanent Address
export const permanentAddressSchema = z.object({
  line1: z
    .string()
    .trim()
    .min(2, "Address line 1 must be at least 2 characters")
    .max(160, "Address line 1 must be at most 160 characters"),
  area: z
    .string()
    .trim()
    .min(2, "Area / locality must be at least 2 characters")
    .max(100, "Area / locality must be at most 100 characters"),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80, "City must be at most 80 characters"),
  state: z
    .string()
    .trim()
    .min(2, "State must be at least 2 characters")
    .max(80, "State must be at most 80 characters"),
  pin: z
    .string()
    .trim()
    .regex(PIN_CODE_REGEX, "Enter a valid 6-digit Indian PIN code"),
});

export type PermanentAddress = z.infer<typeof permanentAddressSchema>;

// Phase 5: Date of Birth & Age Compliance
export type AgeComplianceStatus = "blocked_underage" | "minor_13_17" | "adult";

interface ParsedDob {
  year: number;
  month: number;
  day: number;
}

function parseDobParts(dob: string): ParsedDob | null {
  if (typeof dob !== "string" || !DOB_REGEX.test(dob)) {
    return null;
  }

  const [yearStr, monthStr, dayStr] = dob.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function computeAgeYears(dob: string, now: Date = new Date()): number {
  const parts = parseDobParts(dob.trim());
  if (!parts) {
    throw new AppError(
      "INVALID_DOB",
      400,
      "Date of birth must be a valid calendar date in YYYY-MM-DD format",
    );
  }

  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new AppError("INVALID_DATE", 400, "Reference date is invalid");
  }

  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth() + 1;
  const nowDay = now.getUTCDate();

  let age = nowYear - parts.year;
  if (
    nowMonth < parts.month ||
    (nowMonth === parts.month && nowDay < parts.day)
  ) {
    age -= 1;
  }

  return age;
}

export function classifyAgeCompliance(
  dob: string,
  now: Date = new Date(),
): AgeComplianceStatus {
  const age = computeAgeYears(dob, now);
  if (age < 13) {
    return "blocked_underage";
  }
  if (age < 18) {
    return "minor_13_17";
  }
  return "adult";
}

export const dobSchema = z
  .string()
  .trim()
  .superRefine((val, ctx) => {
    const parts = parseDobParts(val);
    if (!parts) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid calendar date of birth in YYYY-MM-DD format",
      });
      return;
    }

    if (parts.year < 1900) {
      ctx.addIssue({
        code: "custom",
        message: "Date of birth must be on or after 1900-01-01",
      });
      return;
    }

    const now = new Date();
    const todayUtcMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
    );
    const dobUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day);

    if (dobUtcMs > todayUtcMs) {
      ctx.addIssue({
        code: "custom",
        message: "Date of birth cannot be in the future",
      });
    }
  });

export const eligibleDobSchema = dobSchema.refine(
  (dob) => classifyAgeCompliance(dob) !== "blocked_underage",
  {
    message: "UNDERAGE_BLOCKED: Users must be at least 13 years old",
  },
);

// Phase 6: Optional PAN
export const panSchema = z
  .string()
  .transform((val) => val.trim().toUpperCase())
  .pipe(
    z
      .string()
      .regex(PAN_REGEX, "PAN must match format ABCDE1234F (e.g. ABCDE1234F)"),
  )
  .optional();

// Phase 7: Designation
export const DESIGNATION_OPTIONS = [
  "Student",
  "Tourist",
  "Employee",
  "Business",
  "Other",
] as const;

export const designationTypeSchema = z.enum(DESIGNATION_OPTIONS);
export type DesignationType = z.infer<typeof designationTypeSchema>;

export const designationSchema = z.object({
  type: designationTypeSchema,
  detail: z
    .string()
    .trim()
    .max(120, "Designation detail must be at most 120 characters")
    .optional(),
});

export type Designation = z.infer<typeof designationSchema>;

// Phase 8: Optional Workplace
export const workplaceSchema = z
  .string()
  .trim()
  .max(120, "Workplace / institution must be at most 120 characters")
  .optional();

// Phase 9: Trusted Contact & DPDP Consent
export const trustedContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Trusted contact name must be at least 2 characters")
    .max(60, "Trusted contact name must be at most 60 characters"),
  phone: indianMobileSchema,
  relationship: z
    .string()
    .trim()
    .min(2, "Relationship must be at least 2 characters")
    .max(40, "Relationship must be at most 40 characters"),
});

export type TrustedContact = z.infer<typeof trustedContactSchema>;

export const consentSchema = z.object({
  consentGiven: z.literal(true, {
    error: "DPDP 2023 consent is required to continue",
  }),
});

export type ConsentPayload = z.infer<typeof consentSchema>;

// Complete Onboarding Payload (POST /api/onboarding/complete)
export const completeOnboardingSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    authProvider: authProviderSchema,
    phone: indianMobileSchema,
    permanentAddress: permanentAddressSchema,
    dob: dobSchema,
    pan: panSchema,
    designation: designationSchema,
    workplace: workplaceSchema,
    trustedContact: trustedContactSchema.optional(),
    consentGiven: consentSchema.shape.consentGiven,
  })
  .superRefine((data, ctx) => {
    if (classifyAgeCompliance(data.dob) === "blocked_underage") {
      ctx.addIssue({
        code: "custom",
        path: ["dob"],
        message:
          "UNDERAGE_BLOCKED: Users must be at least 13 years old to complete onboarding",
        params: { code: "UNDERAGE_BLOCKED" },
      });
    }

    if (data.trustedContact && data.trustedContact.phone === data.phone) {
      ctx.addIssue({
        code: "custom",
        path: ["trustedContact", "phone"],
        message:
          "SELF_TRUSTED_CONTACT: Trusted contact phone cannot match your own mobile number",
        params: { code: "SELF_TRUSTED_CONTACT" },
      });
    }
  });

export type CompleteOnboardingInput = z.input<typeof completeOnboardingSchema>;
export type CompleteOnboardingOutput = z.infer<typeof completeOnboardingSchema>;

// Checkpoint Patch Payload (PATCH /api/onboarding/checkpoint)
// Explicitly rejects any `pan` field so raw PAN is never persisted in checkpoints.
export const checkpointPatchSchema = z
  .strictObject({
    currentPhase: z.number().int().min(1).max(10).optional(),
    expectedUpdatedAt: z
      .union([z.string().min(1), z.number().finite()])
      .optional(),
    onboardingStatus: z.enum(["in_progress", "blocked_underage"]).optional(),
    fullName: fullNameSchema.optional(),
    email: emailSchema.optional(),
    authProvider: authProviderSchema.optional(),
    phone: indianMobileSchema.optional(),
    permanentAddress: permanentAddressSchema.optional(),
    dob: dobSchema.optional(),
    designation: designationSchema.optional(),
    workplace: workplaceSchema,
    trustedContact: trustedContactSchema.optional(),
    consentGiven: z.boolean().optional(),
    pan: z
      .never({
        error:
          "PAN_NOT_ALLOWED_IN_CHECKPOINT: PAN must not be sent to onboarding checkpoints",
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.phone &&
      data.trustedContact &&
      data.trustedContact.phone === data.phone
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["trustedContact", "phone"],
        message:
          "SELF_TRUSTED_CONTACT: Trusted contact phone cannot match your own mobile number",
        params: { code: "SELF_TRUSTED_CONTACT" },
      });
    }
  });

export type CheckpointPatchInput = z.input<typeof checkpointPatchSchema>;
export type CheckpointPatchOutput = z.infer<typeof checkpointPatchSchema>;
