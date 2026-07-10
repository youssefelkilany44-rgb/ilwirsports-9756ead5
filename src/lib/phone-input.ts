/**
 * Lightweight phone input helpers for the profile editor.
 *
 * We validate against the E.164 format (accepted by nearly every country):
 *   - starts with '+'
 *   - first digit 1-9 (no leading zero on country code)
 *   - 7 to 15 total digits after the '+'
 *
 * `normalizePhoneInput` is called on every keystroke so the field always
 * shows a canonical `+<digits>` string regardless of pasted spaces, dashes,
 * or parentheses. Empty input stays empty (so users can clear the field).
 */
export const PHONE_E164_RE = /^\+[1-9]\d{6,14}$/;

export function normalizePhoneInput(raw: string): string {
  const trimmed = String(raw ?? "").trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[^\d]/g, "");
  if (!digits) return "";
  // Any input becomes E.164-shaped `+<digits>`; if the user didn't type '+',
  // we still prepend it so the live tick can validate a proper country code.
  return hasPlus ? `+${digits}` : `+${digits}`;
}

export function isValidE164Phone(value: string): boolean {
  return PHONE_E164_RE.test(value);
}
