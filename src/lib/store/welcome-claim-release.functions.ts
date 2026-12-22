import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * The shopper pressed "Checkout new items": an explicit act of abandonment of the
 * order parked in this browser. A 10% first-purchase welcome claim can still be
 * held, and until it is gone the new checkout is quoted the full price - MYR
 * 39.00 where they were shown 35.10.
 *
 * THE CLAIM IS KEYED PER USER, NOT PER ORDER. commerce_welcome_claims has one row
 * per user_id (that is its primary key), so the question is "does this user hold a
 * claim, and is it pointing at an order that is not being paid right now", never
 * "does the order they just left hold a claim". The first version of this asked
 * the second question and failed exactly as it was built to: a shopper abandoned
 * order 7EAAB0DC, which held the claim, then left a different order ff3e19d4,
 * which never had it; the release looked for a claim on ff3e19d4, found none, and
 * returned no_claim_for_order while the claim sat on 7EAAB0DC and every new
 * checkout stayed full price.
 *
 * THE SHOPPER'S ACTION IS THE SIGNAL. This releases their claim when they start a
 * new checkout, unless the order the claim sits on shows evidence that money is
 * moving: a payment row in succeeded or pending_review, a signature-valid webhook,
 * or an order that already reached a paid state.
 *
 * What it deliberately does NOT do: wait for the database's own abandonment
 * conditions. The first version copied public.release_expired_reservations() and
 * was useless for the case it existed for - the reservation is still live minutes
 * after the shopper walks away, and pressing "Pay securely" writes a
 * store_payment_attempts row that held the claim for another hour.
 *
 * WHEN THIS PATH IS NOT REACHED AT ALL, and that is the good case: if the
 * returning shopper's basket is identical, the app resumes the parked order
 * instead of showing the gate, so they pay the discounted total on the original
 * order and never arrive here. This is for the shopper who comes back with a
 * different basket, which is exactly when they would otherwise be charged full
 * price for no reason they can see.
 *
 * ACCEPTED COST, on the record: a shopper who releases here, then goes back to a
 * HitPay page still open in another tab and pays the old order, has the discount
 * twice. That is RM 3.90 given away twice to one buyer in a rare case, against a
 * real buyer being quoted more than they were shown at the moment they hesitated.
 * The second is worse.
 *
 * Nothing else changes. No schema change, no view, no trigger, no change to either
 * finalizer, and no grant widened: service_role already holds ALL on the claims
 * table (20260906110000_commerce_quote_snapshot.sql:14).
 */
const ReleaseInput = z.object({ order_id: z.string().uuid() });
// order_id is validated but deliberately NOT used for the match: the claim is
// read by user_id, and the release is keyed to the order the claim actually
// sits on. Wiring this argument back into the lookup reintroduces the defect
// fixed on 2026-12-22 - the claim lives on an earlier order, so matching on the
// order the shopper just left finds nothing and every checkout stays full price.

export type WelcomeClaimRelease = { released: boolean; reason: string };

/** Order states in which the benefit is spent, not merely claimed. */
const SPENT_STATUSES = ["paid", "packed", "shipped", "delivered", "refund_requested", "refunded"];

export const releaseAbandonedWelcomeClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof ReleaseInput>) => ReleaseInput.parse(d))
  .handler(async ({ data, context }): Promise<WelcomeClaimRelease> => {
    const userId = (context as { userId?: string }).userId;
    if (!userId) return { released: false, reason: "no_actor" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. The actor's claim, wherever it is pointing. One row per user by design.
    const { data: claim, error: claimError } = await supabaseAdmin
      .from("commerce_welcome_claims")
      .select("order_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (claimError) return { released: false, reason: "claim_read_failed" };
    const claimOrderId = (claim as { order_id?: string | null } | null)?.order_id ?? null;
    if (!claim || !claimOrderId) return { released: false, reason: "no_claim_for_user" };

    // 2. The order the claim sits on must belong to this actor and must not
    //    already have spent the benefit.
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id,user_id,status")
      .eq("id", claimOrderId)
      .maybeSingle();
    if (orderError) return { released: false, reason: "claim_order_read_failed" };
    const row = order as { user_id?: string | null; status?: string | null } | null;
    if (!row || row.user_id !== userId) return { released: false, reason: "claim_order_not_owned" };
    if (SPENT_STATUSES.includes(String(row.status ?? ""))) return { released: false, reason: "claim_order_paid" };

    // 3. No evidence that this payment is already on its way. These two are the
    //    only money refusals, and both mean money may be moving right now.
    const [payments, webhooks] = await Promise.all([
      supabaseAdmin.from("payments").select("id").eq("order_id", claimOrderId)
        .in("status", ["succeeded", "pending_review"]).limit(1),
      supabaseAdmin.from("webhook_events").select("id").eq("order_id", claimOrderId)
        .eq("signature_valid", true).limit(1),
    ]);
    if (payments.error || webhooks.error) return { released: false, reason: "evidence_read_failed" };
    if ((payments.data?.length ?? 0) > 0) return { released: false, reason: "payment_in_flight" };
    if ((webhooks.data?.length ?? 0) > 0) return { released: false, reason: "webhook_seen" };

    // 4. Release this actor's claim, keyed to the order it actually sits on so no
    //    other row can go. data.order_id is the order they just left; it is
    //    deliberately not used for the match, only for the record.
    const { error: deleteError, count } = await supabaseAdmin
      .from("commerce_welcome_claims")
      .delete({ count: "exact" })
      .eq("user_id", userId)
      .eq("order_id", claimOrderId);
    if (deleteError) return { released: false, reason: "delete_failed" };
    return { released: (count ?? 0) > 0, reason: (count ?? 0) > 0 ? "released" : "no_claim_for_user" };
  });
