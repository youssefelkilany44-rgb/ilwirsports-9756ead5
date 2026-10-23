/**
 * One HitPay checkout for competition entry fees.
 *
 * The bug this exists to fix: both paid-competition registration screens told
 * the captain "You'll be redirected to HitPay after submitting" — and then
 * didn't. `registerForLeagueSeason` / `registerForTournament` wrote a row with
 * `payment_method: "hitpay"` and `status: "pending_payment"`, the page toasted
 * "pending organizer approval", and navigated to the competition. No order, no
 * payment request, no redirect. The captain had been charged nothing, told to
 * wait, and left with no way to pay at all — the entry sat pending forever.
 *
 * Flex entry (`startFlexEntryCheckout`) already did this correctly. This module
 * is that proven sequence, parameterised, so league and tournament entry stop
 * promising a payment they never started.
 *
 * The sequence, and why the order matters:
 *   1. insert an `orders` row FIRST — it is the reference number sent to HitPay
 *      and the key the webhook resolves the entry back from. No order, no way
 *      to confirm a payment later.
 *   2. create the HitPay payment request.
 *   3. record a `payments` row and an audit log.
 * A failure at step 2 leaves a pending order with no payment, which is the
 * benign direction: a stray order reconciles to nothing, whereas a payment with
 * no order is money that cannot be matched to an entry.
 *
 * `notesTag` is the contract with the webhook. It is written into
 * `orders.notes` and parsed on the other side, so its shape is load-bearing:
 * `<kind>:<entity_id>`. Keep it colon-delimited and free of user input.
 *
 * Mode comes from `resolveHitpayMode()`, so this stays in whatever mode the
 * environment is configured for. It does not itself enable live payments.
 */
import { assertHitpayReady, hitpayExpiryDateFromNow, hitpayPaymentRequestsUrl, resolveHitpayMode, type HitpayMode } from "@/lib/hitpay-mode";

export type EntryCheckoutInput = {
  userId: string;
  /** Verified email for the payer. HitPay rejects a request without one. */
  customerEmail: string;
  /** Amount actually owed, after every discount has already been applied. */
  amountCents: number;
  currency: string;
  /** `<kind>:<entity_id>` — parsed by the HitPay webhook. */
  notesTag: string;
  /** Shown to the payer on the HitPay page and on their receipt. */
  name: string;
  /** Path within the app to return to, e.g. `/leagues/abc?paid=1`. */
  redirectPath: string;
  /** Written to `payment_audit_logs.action`. */
  auditAction: string;
};

export type EntryCheckoutResult = {
  url: string;
  order_id: string;
  payment_request_id: string;
  mode: HitpayMode;
};

export function appOrigin(): string {
  return (process.env.PUBLIC_APP_ORIGIN ?? "").replace(/\/$/, "") || "https://ilwirsports.app";
}

/**
 * Create the order and the HitPay payment request for one entry fee.
 *
 * `supabaseAdmin` is passed in rather than imported so this module stays
 * unit-testable without the server client, and so callers that already hold a
 * client do not open a second one.
 */
export async function startEntryCheckout(
  supabaseAdmin: any,
  input: EntryCheckoutInput,
): Promise<EntryCheckoutResult> {
  const amount = Math.max(0, Math.round(input.amountCents));
  if (amount <= 0) throw new Error("entry_is_free");

  const email = input.customerEmail.trim().toLowerCase();
  if (!email) throw new Error("Email required to start payment");

  const mode = resolveHitpayMode();
  // The URL below is derived from `mode`, so the key must be too. Reading
  // process.env.HITPAY_API_KEY directly meant that the moment the owner adds
  // HITPAY_LIVE_API_KEY and flips to live, the Store charges live while this
  // path posts the SANDBOX key to api.hit-pay.com and 4xxs — every entry fee
  // failing while the shop works. assertHitpayReady resolves the mode-paired
  // key and fails closed before a customer is sent anywhere.
  const { apiKey } = assertHitpayReady(mode);
  const currency = (input.currency || "MYR").toUpperCase();

  const { data: order, error: oErr } = await supabaseAdmin
    .from("orders")
    .insert({
      user_id: input.userId,
      status: "pending",
      subtotal_cents: amount,
      shipping_cents: 0,
      total_cents: amount,
      currency,
      notes: input.notesTag,
      shipping_name: input.name,
      // FR-019-14: record the environment in the INSERT itself, not a
      // follow-up update that a crash or a stale deploy can drop.
      payment_mode: mode,
    })
    .select("id")
    .single();
  if (oErr || !order) throw new Error(oErr?.message ?? "order_create_failed");

  // P1-1: server-owned fulfilment binding. The webhook consumes ONLY this
  // row — never orders.notes. The tag stays in `notes` as display text for
  // operators and receipts, but it is not authority anymore.
  // The tag shape is server-vouched: `<kind>:<entity_id>`, colon-delimited,
  // free of user input (see notesTag doc above). A malformed tag here means
  // the caller passed garbage — fail before the payment page, not after.
  const parsedTag = parseEntryTag(input.notesTag);
  if (!parsedTag) throw new Error("entry_tag_invalid");
  const { error: bindErr } = await supabaseAdmin
    .from("order_entitlements")
    .insert({
      order_id: order.id as string,
      kind: parsedTag.kind,
      target_id: parsedTag.entityId,
      user_id: input.userId,
      amount_cents: amount,
      currency,
      state: "pending",
    });
  if (bindErr) throw new Error(bindErr?.message ?? "entitlement_binding_failed");

  // Record which payment environment this entry was created in — now carried
  // in the INSERT above (FR-019-14). The store checkouts have done this since
  // 20260828120000; competition entry never did, so it fell through to the
  // column default of 'sandbox'.

  const origin = appOrigin();
  // T190: no `webhook` parameter on the create call. HitPay deprecated it —
  // delivery is configured only in the dashboard under Developers → Webhook
  // Endpoints. The URL on that line used to read like the thing that delivers
  // the event; nothing in this request does.
  const body = new URLSearchParams({
    amount: (amount / 100).toFixed(2),
    currency,
    reference_number: order.id,
    redirect_url: `${origin}${input.redirectPath}`,
    name: input.name,
    email,
    // FR-019-14: the page must not outlive the entry it was opened for.
    expiry_date: hitpayExpiryDateFromNow(60),
  });

  // Deliberately no `payment_methods[]`: forcing it 422s on sandbox accounts
  // that have not provisioned every rail. Let HitPay offer what the merchant
  // actually has enabled.
  const res = await fetch(hitpayPaymentRequestsUrl(mode), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-BUSINESS-API-KEY": apiKey,
      "X-Requested-With": "XMLHttpRequest",
    },
    body,
  });
  const rawText = await res.text();
  let json: any = {};
  try {
    json = JSON.parse(rawText);
  } catch {
    json = { raw: rawText };
  }
  if (!res.ok) {
    console.error(
      `[entry-checkout] HitPay create failed tag=${input.notesTag} status=${res.status} body=${rawText
        .slice(0, 500)
        .replace(/\s+/g, " ")}`,
    );
    throw new Error(json?.message || `Failed to start payment (${res.status})`);
  }

  await supabaseAdmin.from("payments").insert({
    user_id: input.userId,
    order_id: order.id,
    provider: "hitpay",
    amount_cents: amount,
    currency,
    status: "pending",
    provider_ref: json.id,
  });
  await supabaseAdmin.from("payment_audit_logs").insert({
    actor_id: input.userId,
    action: input.auditAction,
    new_status: "pending_hitpay",
    reason: `order:${order.id} ${input.notesTag}`,
  } as any);

  return {
    url: json.url as string,
    order_id: order.id as string,
    payment_request_id: json.id as string,
    mode,
  };
}

/** Tags the HitPay webhook knows how to settle. Shared so both sides agree. */
export const ENTRY_TAG_LEAGUE = "league_entry";
export const ENTRY_TAG_TOURNAMENT = "tournament_entry";

export function entryTag(kind: string, entityId: string): string {
  return `${kind}:${entityId}`;
}

/**
 * Parse an `orders.notes` value back into its entry kind and id.
 *
 * DISPLAY-ONLY. Since P1-1 this is NOT fulfilment authority — the webhook
 * consumes `order_entitlements` (server-owned, immutable). This stays for
 * admin display / audit copy and for the pre-P1-1 test ratchet. It must never
 * be re-wired into a fulfilment path.
 */
export function parseEntryTag(
  notes: string | null | undefined,
): { kind: string; entityId: string } | null {
  if (!notes) return null;
  const [kind, entityId, ...rest] = notes.split(":");
  if (rest.length > 0) return null;
  if (kind !== ENTRY_TAG_LEAGUE && kind !== ENTRY_TAG_TOURNAMENT) return null;
  if (!entityId) return null;
  return { kind, entityId };
}
