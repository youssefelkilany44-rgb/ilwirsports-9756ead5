/**
 * Phone E.164 normalizer for ILWIR (AI Confirm Calls, OTP, settings, onboarding).
 *
 * Strips spaces, dashes, parens, dots, leading 00 international prefix, and a
 * single leading national-trunk 0 for the default country. Default country =
 * Malaysia (+60), per the brand.
 *
 * Country-aware validation for the ILWIR core footprint (MY / SG / ID / BN /
 * TH): after normalizing, the national part must match that country's known
 * prefix family AND digit bounds. Unknown country codes fall back to the
 * generic E.168 length rule (8–15 digits) so global users are never dropped.
 *
 * Returns null-equivalent ({ ok:false, reason }) when the result can't be
 * coerced to a plausible E.164 string.
 */

export type NormalizeResult =
  | { ok: true; e164: string; country: string }
  | {
      ok: false;
      reason:
        | "empty"
        | "too_short"
        | "too_long"
        | "invalid_chars"
        | "no_country"
        | "invalid_prefix"
        | "invalid_format";
    };

/** Default country: Malaysia (+60). */
const DEFAULT_CC = "60";

/**
 * Per-country digit bounds for the NATIONAL part (country code excluded),
 * derived from ITU/E.164 allocations for the ILWIR footprint:
 *   MY (+60): 8–10 — mobile (1x…) is 9–10, but fixed lines outside the
 *              Klang Valley have only a 7-digit subscriber number, so their
 *              national part is 8 (e.g. 09-123 4567 → 9 1234567). Only 03…
 *              (KL/Selangor) carries an 8-digit subscriber. A flat min of 9
 *              rejected every Penang/Perak/Johor/Kelantan landline.
 *   SG (+65): 8    (3/6/8/9……)
 *   ID (+62): 8–12 (mobile 8xx…)
 *   BN (+673): 7   (2/3/4/7/8……)
 *   TH (+66): 8–9  (mobile 6/8/9…, landline 2…)
 * Generous on purpose — these are bounds checks, not carrier databases.
 */
const COUNTRY_RULES: Record<string, { min: number; max: number }> = {
  "60": { min: 8, max: 10 },
  "65": { min: 8, max: 8 },
  "62": { min: 8, max: 12 },
  "673": { min: 7, max: 7 },
  "66": { min: 8, max: 9 },
};

/** ISO alpha-2 for a numeric country code (ILWIR footprint only). */
function isoFor(cc: string): string {
  switch (cc) {
    case "60":
      return "MY";
    case "65":
      return "SG";
    case "62":
      return "ID";
    case "673":
      return "BN";
    case "66":
      return "TH";
    default:
      return "";
  }
}

export function normalizeToE164(
  raw: string | null | undefined,
  defaultCc: string = DEFAULT_CC,
): NormalizeResult {
  if (!raw) return { ok: false, reason: "empty" };
  let s = String(raw).trim();
  if (!s) return { ok: false, reason: "empty" };

  // Reject letters outright — everything else benign gets stripped below.
  if (/[A-Za-z]/.test(s)) return { ok: false, reason: "invalid_chars" };

  // Strip everything except digits + leading +.
  // A '+' ANYWHERE marks international format — "(+60)12-3456789" must not be
  // treated as national (it would get the default CC prepended twice).
  const hasPlus = s.includes("+");
  s = s.replace(/[^\d]/g, "");
  if (!s) return { ok: false, reason: "empty" };

  let ccUsed = "";
  if (!hasPlus && s.startsWith("00")) {
    // 00 international prefix → resolve the country from the digits.
    s = s.slice(2);
  } else if (!hasPlus) {
    // National format: drop a single trunk 0 and apply the default country.
    if (s.startsWith("0")) s = s.slice(1);
    ccUsed = defaultCc;
    s = defaultCc + s;
  }

  if (!ccUsed) {
    // Resolve which known CC prefixes this number starts with (longest first
    // so 673 wins over 67-style ambiguity — none today, but future-proof).
    const known = Object.keys(COUNTRY_RULES).sort((a, b) => b.length - a.length);
    for (const cc of known) {
      if (s.startsWith(cc)) {
        ccUsed = cc;
        break;
      }
    }
  }

  if (s.length < 8) return { ok: false, reason: "too_short" };
  if (s.length > 15) return { ok: false, reason: "too_long" };
  if (!/^\d+$/.test(s)) return { ok: false, reason: "invalid_chars" };

  // Country-aware bounds check for the ILWIR footprint.
  if (ccUsed) {
    const rule = COUNTRY_RULES[ccUsed];
    if (rule) {
      const national = s.slice(ccUsed.length);
      if (national.length < rule.min || national.length > rule.max) {
        return { ok: false, reason: "invalid_prefix" };
      }
      // MY widened its floor to 8 for landlines; keep mobile strict so the
      // extra digit of slack cannot smuggle through a short 01x number.
      if (ccUsed === "60" && national.startsWith("1") && national.length < 9) {
        return { ok: false, reason: "invalid_prefix" };
      }
    }
    // No rule for this CC → generic length bounds already passed.
  } else if (s.startsWith("0")) {
    // An international number whose national part still leads with a trunk 0
    // is malformed (e.g. "+60012…" where 0 isn't part of the CC).
    return { ok: false, reason: "invalid_format" };
  }

  return { ok: true, e164: `+${s}`, country: ccUsed ? isoFor(ccUsed) : "" };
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
    case "invalid_prefix":
      return "Phone number does not match a valid format for its country code.";
    case "invalid_format":
      return "Phone number is not a valid international number.";
  }
}
