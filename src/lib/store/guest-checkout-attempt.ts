import type { HashedCommerceQuote } from "@/lib/commerce-quote";
import type { CommerceLineRequest } from "@/lib/commerce-line-request";
import { isReceiptIdentifier } from "@/lib/store/digital-journey-evidence";

export type GuestOrderInput = {
  email: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  shipping_city: string;
  shipping_postcode: string;
  shipping_country: string;
  notes: string | null;
  reward_code: string | null;
  selected_gift_variant_id?: string | null;
  expected_quote_hash: string;
  items: CommerceLineRequest[];
};

export type GuestOrderResult = {
  id: string;
  guest_token: string;
  total_cents: number;
  currency: string;
};

export type GuestPaymentResult = {
  url: string;
  id: string;
  mode: "sandbox" | "live";
  order_id: string;
  guest_token: string;
};

export type GuestOrderAttempt = {
  order: GuestOrderResult;
  input: GuestOrderInput;
  quote: HashedCommerceQuote;
};

type GuestOrderCreator = (args: { data: GuestOrderInput }) => Promise<GuestOrderResult>;
type GuestPaymentStarter = (args: {
  data: { order_id: string; guest_token: string };
}) => Promise<Omit<GuestPaymentResult, "guest_token">>;

function cloneAndFreeze<T>(value: T): T {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => cloneAndFreeze(item))) as T;
  }
  if (value !== null && typeof value === "object") {
    const copy = Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
        key,
        cloneAndFreeze(nested),
      ]),
    );
    return Object.freeze(copy) as T;
  }
  return value;
}

function freezeGuestOrderAttempt(
  order: GuestOrderResult,
  input: GuestOrderInput,
  quote: HashedCommerceQuote,
): GuestOrderAttempt {
  return cloneAndFreeze({ order, input, quote }) as GuestOrderAttempt;
}

/**
 * A payment response that is missing its provider reference, points at another
 * order, or changes environment between attempts must stop the checkout — not
 * open a payment page anyway.
 *
 * Both the embedded HitPay drawer and the full-page redirect fallback read
 * `url`, `id` (the payment_request_id) and `mode` from this object. On mobile
 * the redirect leaves the app entirely and comes back through
 * /checkout/success?order_id=…&token=…, so a half-formed response here becomes
 * a customer who paid against something we cannot match on return.
 */
export function assertGuestPaymentResponse(
  payment: Omit<GuestPaymentResult, "guest_token">,
  expected: { orderId: string; previousMode?: "sandbox" | "live" | null },
): Omit<GuestPaymentResult, "guest_token"> {
  const paymentRequestId = typeof payment?.id === "string" ? payment.id.trim() : "";
  const url = typeof payment?.url === "string" ? payment.url.trim() : "";
  if (!paymentRequestId) throw new Error("PAYMENT_REQUEST_ID_MISSING");
  if (!url) throw new Error("PAYMENT_URL_MISSING");
  if (payment.mode !== "sandbox" && payment.mode !== "live") {
    throw new Error("PAYMENT_MODE_INVALID");
  }
  if (payment.order_id !== expected.orderId) {
    throw new Error("PAYMENT_ORDER_MISMATCH");
  }
  if (expected.previousMode && expected.previousMode !== payment.mode) {
    // The environment changed underneath a resumed order. One of the two
    // attempts is real money and the other is a test; never guess.
    throw new Error("PAYMENT_MODE_CHANGED");
  }
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error("PAYMENT_URL_INVALID"); }
  const host = parsed.hostname;
  const sandboxHost = host === "sandbox.hit-pay.com" || host.endsWith(".sandbox.hit-pay.com");
  const providerHost = host === "hit-pay.com" || host.endsWith(".hit-pay.com");
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port ||
      !providerHost || (payment.mode === "sandbox") !== sandboxHost) throw new Error("PAYMENT_URL_INVALID");
  return { ...payment, id: paymentRequestId, url: parsed.href };
}

export class GuestOrderCreationUncertain extends Error {
  constructor() {
    super("We could not confirm whether your order was created. Check your receipt email or contact support before starting another checkout.");
    this.name = "GuestOrderCreationUncertain";
  }
}

function assertOrderEvidence(order: GuestOrderResult, quote: HashedCommerceQuote) {
  if (!isReceiptIdentifier(order?.id) || !isReceiptIdentifier(order?.guest_token) ||
      !Number.isSafeInteger(order?.total_cents) || order.total_cents <= 0 ||
      order.total_cents !== quote.grand_total_cents || order.currency !== quote.currency) {
    throw new GuestOrderCreationUncertain();
  }
}

export async function createOrResumeGuestOrder({
  attempt,
  input,
  quote,
  createOrder,
  onOrderCreated,
  assertCurrent = () => {},
}: {
  attempt: GuestOrderAttempt | null;
  input: GuestOrderInput;
  quote: HashedCommerceQuote;
  createOrder: GuestOrderCreator;
  onOrderCreated?: (attempt: GuestOrderAttempt) => void;
  assertCurrent?: () => void;
}): Promise<GuestOrderAttempt> {
  assertCurrent();
  let current = attempt;
  if (!current) {
    // Freeze BEFORE the asynchronous creation. The response must belong to the
    // exact quote submitted, even if form values mutate while awaiting it.
    const frozenInput = cloneAndFreeze(input);
    const frozenQuote = cloneAndFreeze(quote);
    if (!/^[0-9a-f]{64}$/i.test(frozenQuote.quote_hash) ||
        frozenInput.expected_quote_hash !== frozenQuote.quote_hash ||
        !Number.isSafeInteger(frozenQuote.grand_total_cents) || frozenQuote.grand_total_cents <= 0 ||
        !/^[A-Z]{3}$/.test(frozenQuote.currency)) throw new Error("Refresh your checkout quote before paying.");
    let order: GuestOrderResult;
    try {
      order = await createOrder({ data: frozenInput });
      assertOrderEvidence(order, frozenQuote);
    } catch {
      // Without a canonical creation idempotency key even a lost response
      // might represent a committed order. No blind retry on this page.
      assertCurrent();
      throw new GuestOrderCreationUncertain();
    }
    assertCurrent();
    current = freezeGuestOrderAttempt(order, frozenInput, frozenQuote);
    onOrderCreated?.(current);
  }
  assertOrderEvidence(current.order, current.quote);
  assertCurrent();
  return current;
}

export async function createOrResumeGuestPayment({
  attempt,
  input,
  quote,
  createOrder,
  startPayment,
  onOrderCreated,
  previousMode = null,
  assertCurrent = () => {},
}: {
  attempt: GuestOrderAttempt | null;
  input: GuestOrderInput;
  quote: HashedCommerceQuote;
  createOrder: GuestOrderCreator;
  startPayment: GuestPaymentStarter;
  onOrderCreated?: (attempt: GuestOrderAttempt) => void;
  previousMode?: "sandbox" | "live" | null;
  assertCurrent?: () => void;
}): Promise<{ attempt: GuestOrderAttempt; payment: GuestPaymentResult }> {
  const current=await createOrResumeGuestOrder({attempt,input,quote,createOrder,onOrderCreated,assertCurrent});
  const payment = assertGuestPaymentResponse(
    await startPayment({
      data: { order_id: current.order.id, guest_token: current.order.guest_token },
    }),
    { orderId: current.order.id, previousMode },
  );
  assertCurrent();
  return {
    attempt: current,
    payment: { ...payment, guest_token: current.order.guest_token },
  };
}


/** The signed provider reply has both canonical reference fields. Neither a
 * partial reply nor a legacy redirect is proof that this order can be paid. */
export function assertMemberPaymentResponse(value: unknown, expected: {orderId:string; previousMode?:"sandbox"|"live"|null}) {
  const reply = value as (Omit<GuestPaymentResult,"guest_token"> & {payment_request_id?:unknown}) | null;
  if (!reply || typeof reply.payment_request_id !== "string" || reply.payment_request_id !== reply.id) throw new Error("PAYMENT_REQUEST_ID_MISMATCH");
  return assertGuestPaymentResponse(reply, expected);
}
