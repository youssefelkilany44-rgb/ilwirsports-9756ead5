/**
 * Phase E Task 2 — how a customer refers to an order, and how they reach a
 * human about it.
 *
 * Pure (no React, no Supabase) so the customer order card, the checkout
 * receipt and the admin order detail all build the same reference string and
 * the same contact link. Task 4 reuses `whatsappOrderInquiryUrl` rather than
 * re-deriving the link shape in the admin route.
 *
 * WHY THE `whatsapp://` SCHEME AND NOT `wa.me`
 *
 * The Phase E plan sketched `https://wa.me/<digits>?text=…`. This repository
 * forbids that: `src/test/whatsapp-no-inapp-rendering-regression.test.ts` fails
 * any tracked source file under `src/` that mentions `wa.me`, because wa.me
 * 302s to api.whatsapp.com, which sends `X-Frame-Options: DENY` and dies with
 * ERR_BLOCKED_BY_RESPONSE inside the Lovable preview iframe and in-app
 * webviews. `src/lib/external-open.ts` already encodes the house rule: use the
 * `whatsapp://send` scheme for every platform. The scheme takes a recipient
 * (`phone=`) as well as `text=`, so nothing is lost. Repository contract wins
 * over the plan sketch.
 */

/**
 * The reference a customer can read out loud: `#A099BD6D`.
 *
 * The order card used to print `o.id.slice(0, 8)` bare — eight lowercase hex
 * characters with no marker, which reads as debug output rather than as "this
 * is your order number". Uppercase + `#` makes it quotable over the phone.
 */
export function formatOrderRef(orderId: string | null | undefined): string {
  const id = String(orderId ?? "").trim();
  if (!id) return "";
  return `#${id.slice(0, 8).toUpperCase()}`;
}

/** Digits only — the scheme rejects `+`, spaces and dashes. */
function phoneDigits(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/\D+/g, "");
}

/**
 * A WhatsApp inquiry addressed to the store, prefilled with the order
 * reference so the shopkeeper does not have to ask "which order?".
 *
 * Returns `null` when no number is configured, so the caller renders NOTHING
 * rather than a control that opens WhatsApp with no recipient. A button that
 * looks live and goes nowhere is the defect, not the placeholder.
 */
export function whatsappOrderInquiryUrl(
  whatsappNumber: string | null | undefined,
  orderId: string | null | undefined,
): string | null {
  const digits = phoneDigits(whatsappNumber);
  // Shortest plausible E.164 national number; `setStoreWhatsappNumber`
  // validates `^\+[0-9]{8,16}$`, so anything shorter is not a real number.
  if (digits.length < 8) return null;
  const ref = formatOrderRef(orderId);
  if (!ref) return null;
  const text = `Hi ILWIR, I have a question about order ${ref}.`;
  return `whatsapp://send?phone=${digits}&text=${encodeURIComponent(text)}`;
}

/**
 * Deep link into the existing support thread surface carrying the order.
 * `/settings/support/contact` reads `order` (and an optional `topic`) and
 * shows the customer which order the conversation is about, so "Request a
 * refund" lands somewhere that already knows the context.
 */
export function supportHrefForOrder(
  orderId: string | null | undefined,
  topic?: "refund",
): string {
  const id = String(orderId ?? "").trim();
  const base = "/settings/support/contact";
  if (!id) return base;
  const params = new URLSearchParams({ order: id });
  if (topic) params.set("topic", topic);
  return `${base}?${params.toString()}`;
}
