import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { computeVolumeDiscount } from "@/lib/store-offers";

/**
 * The volume discount, resolved once and written authoritatively.
 *
 * WHY THIS FILE EXISTS
 *
 * `store_volume_tiers` was empty until 2026-09-06, so the code below had never
 * actually fired in production. The migration that seeded a live "10% off at
 * qty >= 3" rule switched it on, and it switched on two defects at the same
 * time:
 *
 * 1. SIGNED-IN: the discount was persisted with
 *        await supabase.from("orders").update({ volume_discount_cents: ... })
 *    - the request-scoped client, subject to the customer's own RLS, with the
 *    `error` never destructured. Same shape as the webhook and the payments
 *    row. And the whole block sits inside `catch (e) { console.warn(...) }`,
 *    so even a thrown error is swallowed. A rejected write therefore looked
 *    exactly like a successful one, and the customer would have been shown
 *    -10% in the cart and charged the full amount.
 *
 * 2. GUEST: there was no volume-tier logic at all. Zero occurrences in
 *    guest-checkout.functions.ts. But the cart UI computes the discount
 *    client-side from `store_volume_tiers`, whose read policy is
 *    `USING (active = true)` with no role restriction - so it is readable by
 *    anon. A guest saw the discount and the order never applied it.
 *
 * Both are the same failure in the end: what the customer is charged silently
 * disagrees with what the customer was shown.
 *
 * THE RULE THIS ENCODES
 *
 * A bookkeeping row may fail quietly (see payments-record.server.ts - blocking
 * a sale to protect a ledger row is the wrong trade). A PRICE may not. If the
 * discount cannot be written and verified, the checkout must stop, because the
 * alternative is charging a customer more than the number they agreed to.
 */

export interface VolumeLine {
  product_id: string;
  product_title: string | null;
  quantity: number;
  line_cents: number;
}

export interface ResolvedVolumeDiscount {
  discountCents: number;
  applied: unknown[];
}

export class MoneyParityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyParityError";
  }
}

/**
 * Read the active tiers and compute the discount. Read-only.
 *
 * Uses the same `computeVolumeDiscount` the cart renders with, so the number
 * the customer sees and the number that is charged come from one function
 * rather than two implementations that agree today.
 */
export async function resolveVolumeDiscount(
  lines: VolumeLine[],
): Promise<ResolvedVolumeDiscount> {
  const { data: tiers, error } = await supabaseAdmin
    .from("store_volume_tiers")
    .select("id, product_id, min_qty, discount_pct, active")
    .eq("active", true);

  if (error) {
    // Cannot price the basket. Refusing is correct: the cart has already shown
    // the customer a discount computed from these same rows.
    throw new MoneyParityError(
      `could not read volume tiers, refusing to price this order: ${error.code ?? "error"}: ${error.message}`,
    );
  }

  const result = computeVolumeDiscount(lines as any, (tiers ?? []) as any);
  return {
    discountCents: Math.max(0, result.discount_cents ?? 0),
    applied: (result.applied ?? []) as unknown[],
  };
}

/**
 * Write the discount onto an existing order and prove it landed.
 *
 * Two things are deliberate:
 *  - it writes through `supabaseAdmin`, because a server-computed price must
 *    not depend on the customer holding an UPDATE grant on their own order;
 *  - it reads the row back. `orders_discount_change_recompute` fires on this
 *    column, and an accepted write that a trigger then overrode is still a
 *    failure. That distinction is exactly what the webhook outage taught.
 */
export async function persistVolumeDiscount(
  orderId: string,
  discountCents: number,
): Promise<void> {
  if (discountCents <= 0) return;

  const { data, error } = await supabaseAdmin
    .from("orders")
    .update({ volume_discount_cents: discountCents })
    .eq("id", orderId)
    .select("id, volume_discount_cents")
    .maybeSingle();

  if (error) {
    throw new MoneyParityError(
      `order ${orderId}: volume discount write rejected (${error.code ?? "error"}: ${error.message})`,
    );
  }
  if (!data) {
    throw new MoneyParityError(
      `order ${orderId}: volume discount write matched no order row`,
    );
  }
  const stored = Number((data as any).volume_discount_cents ?? 0);
  if (stored !== discountCents) {
    throw new MoneyParityError(
      `order ${orderId}: volume discount stored as ${stored} but ${discountCents} was applied in the cart`,
    );
  }
}
