/**
 * Phone input helpers backed by libphonenumber-js.
 *
 * Validation uses Google's libphonenumber metadata so per-country lengths
 * and prefixes are correct (e.g. MY mobile `+60179242617` is accepted,
 * `+60123` is rejected). The optional `defaultCountry` lets callers pass
 * unprefixed input like `0179242617` or `60179242617` with a country
 * selector; without it we require explicit `+<cc>` shape.
 */
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

// Shape gate — accepts +<countrycode><subscriber>, 8-16 chars. Kept for
// callers that only need a shape check (tests, telemetry).
export const PHONE_E164_RE = /^\+[1-9]\d{6,14}$/;

export function normalizePhoneInput(raw: string, defaultCountry?: CountryCode): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  const hasPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/[^\d]/g, "");
  if (!digits) return "";
  // International dial prefix `00` → `+`.
  if (!hasPlus && digits.startsWith("00")) {
    digits = digits.slice(2);
    return digits ? `+${digits}` : "";
  }
  if (hasPlus) return `+${digits}`;
  // Bare digits + a known default country → let libphonenumber canonicalise.
  if (defaultCountry) {
    const parsed = parsePhoneNumberFromString(digits, defaultCountry);
    if (parsed?.number) return parsed.number as string;
  }
  return `+${digits}`;
}

/**
 * True when the value parses as a real dialable international number. When
 * `defaultCountry` is supplied, unprefixed input is interpreted in that
 * country; otherwise the value must already start with `+`.
 */
export function isValidE164Phone(value: string, defaultCountry?: CountryCode): boolean {
  if (!value) return false;
  try {
    if (value.startsWith("+")) {
      if (!PHONE_E164_RE.test(value)) return false;
      const parsed = parsePhoneNumberFromString(value);
      return !!parsed && parsed.isValid();
    }
    if (defaultCountry) {
      const parsed = parsePhoneNumberFromString(value, defaultCountry);
      return !!parsed && parsed.isValid();
    }
    return false;
  } catch {
    return false;
  }
}

/** Canonical E.164 form (only when valid), otherwise the input unchanged. */
export function formatE164(value: string, defaultCountry?: CountryCode): string {
  try {
    const parsed = parsePhoneNumberFromString(value, defaultCountry);
    if (parsed && parsed.isValid()) return parsed.number as string;
  } catch {
    /* ignore */
  }
  return value;
}
