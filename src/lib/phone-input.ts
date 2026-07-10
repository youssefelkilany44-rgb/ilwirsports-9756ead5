/**
 * Phone input helpers backed by libphonenumber-js.
 *
 * We validate per-country using Google's libphonenumber metadata (via the
 * `libphonenumber-js` port), so lengths and prefixes are correct for every
 * country — e.g. Malaysia mobile `+60179242617` (11 digits) is accepted,
 * but `+60123` (too short for MY) is rejected. Any input the parser
 * recognises as a valid international number ticks green.
 *
 * `normalizePhoneInput` runs on every keystroke and keeps a canonical
 * `+<digits>` shape so the live validity check is deterministic regardless
 * of pasted spaces, dashes, parentheses, or a `00` prefix. Empty input
 * stays empty (users can clear the field).
 */
import { parsePhoneNumberFromString } from "libphonenumber-js";

// E.164 shape gate — accepts +<countrycode><subscriber>, 8–16 chars.
// Kept for callers that only need a shape check (tests, telemetry).
export const PHONE_E164_RE = /^\+[1-9]\d{6,14}$/;

export function normalizePhoneInput(raw: string): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  // Preserve a leading `+`, strip everything else that isn't a digit.
  // Also treat a leading `00` (international dial prefix) as `+`.
  const hasPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (!hasPlus && digits.startsWith("00")) {
    digits = digits.slice(2);
    return digits ? `+${digits}` : "";
  }
  return `+${digits}`;
}

/**
 * True when the value parses as a real, dialable international number for
 * some country (per libphonenumber metadata). This is the "green tick"
 * signal — it enforces per-country length + prefix rules, not just E.164
 * shape.
 */
export function isValidE164Phone(value: string): boolean {
  if (!value || !value.startsWith("+")) return false;
  if (!PHONE_E164_RE.test(value)) return false;
  try {
    const parsed = parsePhoneNumberFromString(value);
    return !!parsed && parsed.isValid();
  } catch {
    return false;
  }
}

/** Canonical E.164 form (only when valid), otherwise the input unchanged. */
export function formatE164(value: string): string {
  try {
    const parsed = parsePhoneNumberFromString(value);
    if (parsed && parsed.isValid()) return parsed.number as string;
  } catch {
    /* ignore */
  }
  return value;
}
