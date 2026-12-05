/**
 * Resolve the ILWIR reference (order / membership id) from a HitPay webhook body.
 * charge.created style bodies carry `reference_number` at the top level. Refund
 * deliveries (status refunded / partially_refunded, observed in sandbox) do not:
 * the reference only exists inside the nested `payment_request` object, which
 * HitPay sends as a JSON string. Top-level values always win.
 */
export function resolveHitpayReference(payload: Record<string, unknown>): string | null {
  const top = payload.reference_number || payload.reference;
  if (typeof top === "string" && top) return top;
  let pr: unknown = payload.payment_request;
  if (typeof pr === "string") {
    try {
      pr = JSON.parse(pr);
    } catch {
      return null;
    }
  }
  if (pr && typeof pr === "object") {
    const ref = (pr as Record<string, unknown>).reference_number;
    if (typeof ref === "string" && ref) return ref;
  }
  return null;
}
