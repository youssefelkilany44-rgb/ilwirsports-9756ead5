/**
 * A102: one uploaded reusable QR supports several player-selected fees ONLY
 * when the bank app allows the customer to enter a new payment amount.
 * PayNet EMVCo: initiation method 11 = static; tag 54 means fixed amount.
 *
 * This is host-side early validation, NOT a signed server attestation.
 * Production flag remains OFF until the backend can reverify the QR.
 */
import { parsePaymentQrPayload } from "@/lib/payment-qr-payload";

export type SplitHalvesQrVerdict =
  | { ok: true }
  | { ok: false; reason: string };

export function verifyReusableSplitHalvesQr(raw: string): SplitHalvesQrVerdict {
  const result = parsePaymentQrPayload(raw);
  if (!result.ok) {
    return { ok: false, reason: result.reason };
  }
  if (result.kind !== "emvco") {
    return {
      ok: false,
      reason: "Use a reusable static DuitNow QR, not a payment link. The QR must let every player enter their own package price.",
    };
  }
  if (!result.isStatic || result.fixedAmount !== null) {
    return {
      ok: false,
      reason: "That QR contains a locked payment amount. Upload a static DuitNow QR without an embedded amount to support 1H, 2H and Full prices.",
    };
  }
  if (result.countryCode !== "MY" || result.currencyNumeric !== "458") {
    return {
      ok: false,
      reason: "Split-Halves needs a Malaysian Ringgit DuitNow QR (MY / MYR).",
    };
  }
  return { ok: true };
}
