export const PHONE_DIGIT_LENGTH = 10;
export const PHONE_10_DIGIT_REGEX = /^\d{10}$/;
export const PHONE_VALIDATION_MESSAGE =
  "Enter a valid 10-digit contact number (numbers only)";

/**
 * Strips all non-digit characters and locks length to at most 10 digits.
 * Use on every phone / contact number input so only numbers (max 10) can be entered.
 */
export function sanitizePhoneInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, PHONE_DIGIT_LENGTH);
}

/**
 * Normalizes a previously stored phone string (e.g. "+91-9876543210") to at most 10 digits
 * when pre-filling edit forms.
 */
export function normalizeExistingPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.length > PHONE_DIGIT_LENGTH
    ? digits.slice(-PHONE_DIGIT_LENGTH)
    : digits;
}
