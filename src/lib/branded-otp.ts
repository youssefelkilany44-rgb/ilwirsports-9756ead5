/**
 * ILWIR-branded OTP message constants.
 *
 * NOT sent in this phase — phone verification is intentionally OFF until a
 * provider is wired. These constants exist so when SMS/WhatsApp OTP is turned
 * on later, the copy + autofill metadata are already brand-correct and there's
 * a single source of truth.
 *
 * SMS body uses the Android SMS Retriever convention:
 *   leading "<#>" + trailing 11-char {{app_hash}} → autofill on Android
 *   one-time-code autofill on iOS works off the bare numeric code.
 *
 * The Cloud SMS template default ("Your code is {{ .Code }}") should be
 * replaced in the auth dashboard with `CLOUD_SMS_TEMPLATE` below so any
 * fallback path also speaks in the ILWIR voice.
 */

export const OTP_CONFIG = {
  digits: 6,
  ttlSeconds: 5 * 60,
  singleUse: true,
} as const;

/** Android SMS Retriever-compatible. `{code}` and `{app_hash}` get replaced. */
export const SMS_OTP_TEMPLATE =
  "<#> ILWIR: {code} is your verification code. Valid 5 min. Don't share it. No ego, just ILWIR.\n{app_hash}";

/** WhatsApp body — code first, brand voice, no leading sentinel. */
export const WHATSAPP_OTP_TEMPLATE =
  "ILWIR: {code} is your verification code. Valid 5 min. Don't share it. No ego, just ILWIR.";

/**
 * Drop-in replacement for the Cloud SMS template default
 * ("Your code is {{ .Code }}"). Configure in Cloud → Auth → SMS templates.
 */
export const CLOUD_SMS_TEMPLATE =
  "Your ILWIR code is {{ .Code }} — valid 5 min. Don't share it. No ego, just ILWIR.";

export function renderSmsOtp(code: string, appHash: string): string {
  return SMS_OTP_TEMPLATE.replace("{code}", code).replace("{app_hash}", appHash);
}

export function renderWhatsappOtp(code: string): string {
  return WHATSAPP_OTP_TEMPLATE.replace("{code}", code);
}
