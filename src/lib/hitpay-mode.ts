/**
 * The single place that decides whether a payment is real money.
 *
 * Four checkout surfaces each read HITPAY_MODE themselves, and they did not
 * agree. Three normalised the value; flex-league entry compared it raw:
 *
 *     mode: process.env.HITPAY_MODE === "live" ? "live" : "sandbox"
 *
 * With HITPAY_MODE=LIVE that surface still POSTed to api.hit-pay.com — a real
 * charge — while telling the client the payment was a sandbox one. Nobody
 * writes "LIVE" on purpose, but this is the one setting in the app where
 * being wrong costs a customer money, and it gets typed by hand exactly once,
 * under pressure, on launch day.
 *
 * Default is sandbox: an unset, empty or unrecognised value must never be
 * read as live.
 */
export type HitpayMode = "live" | "sandbox";

export function resolveHitpayMode(raw: string | undefined = process.env.HITPAY_MODE): HitpayMode {
  return (raw ?? "").trim().toLowerCase() === "live" ? "live" : "sandbox";
}

export function hitpayApiBase(mode: HitpayMode = resolveHitpayMode()): string {
  return mode === "live" ? "https://api.hit-pay.com" : "https://api.sandbox.hit-pay.com";
}

export function hitpayPaymentRequestsUrl(mode: HitpayMode = resolveHitpayMode()): string {
  return `${hitpayApiBase(mode)}/v1/payment-requests`;
}
