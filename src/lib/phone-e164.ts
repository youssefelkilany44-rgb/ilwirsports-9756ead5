/**
 * Phone E.164 normalizer for ILWIR AI Confirm Calls.
 *
 * Strict-ish: strips spaces, dashes, parens, leading 00, and leading 0 for the
 * default country. Default country = Malaysia (+60), per the brand.
 * Returns null when the result can't be coerced to a plausible E.164 string.
 */

export type NormalizeResult =
  | { ok: true; e164: string }
  | { ok: false; reason: "empty" | "too_short" | "too_long" | "invalid_chars" | "no_country" };

const DEFAULT_CC = "60"; // Malaysia

export function normalizeToE164(
  raw: string | null | undefined,
  defaultCc = DEFAULT_CC,
): NormalizeResult {
  if (!raw) return { ok: false, reason: "empty" };
  let s = String(raw).trim();
  if (!s) return { ok: false, reason: "empty" };

  // Reject if it contains letters or weird symbols beyond + ( ) - space digit.
  if (/[A-Za-z]/.test(s)) return { ok: false, reason: "invalid_chars" };

  // Strip everything except digits + leading +.
  const hasPlus = s.startsWith("+");
  s = s.replace(/[^\d]/g, "");
  if (!s) return { ok: false, reason: "empty" };

  // 00 international prefix → +
  if (!hasPlus && s.startsWith("00")) {
    s = s.slice(2);
  } else if (!hasPlus) {
    // Drop a single leading 0 (national trunk) and prepend default country.
    if (s.startsWith("0")) s = s.slice(1);
    s = defaultCc + s;
  }

  if (s.length < 8) return { ok: false, reason: "too_short" };
  if (s.length > 15) return { ok: false, reason: "too_long" };
  if (!/^\d+$/.test(s)) return { ok: false, reason: "invalid_chars" };

  return { ok: true, e164: `+${s}` };
}

export function describeNormalizeError(r: Exclude<NormalizeResult, { ok: true }>): string {
  switch (r.reason) {
    case "empty":
      return "Phone number is missing.";
    case "too_short":
      return "Phone number is too short.";
    case "too_long":
      return "Phone number is too long.";
    case "invalid_chars":
      return "Phone number contains invalid characters.";
    case "no_country":
      return "Phone number is missing a country code.";
  }
}
