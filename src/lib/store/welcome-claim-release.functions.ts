import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * The shopper pressed "Checkout new items": an explicit act of abandonment of the
 * order parked in this browser. A 10% first-purchase welcome claim can still be
 * sitting on that unpaid order, and until it is gone the new checkout is quoted
 * the full price - MYR 39.00 where they were shown 35.10.
 *
 * THE SHOPPER'S ACTION IS THE SIGNAL. This releases the claim when that action
 * fires and the old order shows no evidence that money is on its way: no payment
 * row in succeeded or pending_review, and no signature-valid webhook.
 *
 * It deliberately does NOT wait for the database's own abandonment conditions.
 * The first version of this did, copying public.release_expired_reservations(),
 * and it was useless for the case it existed for: the reservation is still live
 * minutes after the shopper walks away, and pressing "Pay securely" writes a
 * store_payment_attempts row that holds the claim for another hour. The release
 * only fired when the sweeper would already have abandoned the order by itself.
 *
 * ACCEPTED COST, on the record: a shopper who releases the claim here, then goes
 * back to a HitPay page still open in another tab and pays the old order, has the
 * discount twice. That is RM 3.90 given away twice to one buyer in a rare case,
 * against a real buyer being quoted more than they were shown at the moment they
 * hesitated. The second is worse.
 *
 * Nothing else changes. No schema change, no view, no trigger, no change to
 * either finalizer, and no grant widened: service_role already holds ALL on the
 * claims table (20260906110000_commerce_quote_snapshot.sql:14).
 */
const ReleaseInput = z.object({ order_id: z.string().uuid() });

export type WelcomeClaimRelease = { released: boolean; reason: string };

export const releaseAbandonedWelcomeClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: z.infer<typeof ReleaseInput>) => ReleaseInput.parse(d))
  .handler(async ({ data, context }): Promise<WelcomeClaimRelease> => {
    const userId = (context as { userId?: string }).userId;
    if (!userId) return { released: false, reason: "no_actor" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. The claim must point at exactly this order, for this actor.
    const { data: claim, error: claimError } = await supabaseAdmin
      .from("commerce_welcome_claims")
      .select("order_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (claimError) return { released: false, reason: "claim_read_failed" };
    if (!claim || (claim as { order_id?: string | null }).order_id !== data.order_id) {
      return { released: false, reason: "no_claim_for_order" };
    }

    // 2. The order must be this actor's and still unpaid.
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id,user_id,status")
      .eq("id", data.order_id)
      .maybeSingle();
    if (orderError) return { released: false, reason: "order_read_failed" };
    const row = order as { user_id?: string | null; status?: string | null } | null;
    if (!row || row.user_id !== userId) return { released: false, reason: "no_order_for_actor" };
    if (row.status !== "pending") return { released: false, reason: "not_pending" };

    // 3. No evidence that this payment is already on its way. These two are the
    //    only refusals left, and both mean money may be moving right now.
    const [payments, webhooks] = await Promise.all([
      supabaseAdmin.from("payments").select("id").eq("order_id", data.order_id)
        .in("status", ["succeeded", "pending_review"]).limit(1),
      supabaseAdmin.from("webhook_events").select("id").eq("order_id", data.order_id)
        .eq("signature_valid", true).limit(1),
    ]);
    if (payments.error || webhooks.error) return { released: false, reason: "evidence_read_failed" };
    if ((payments.data?.length ?? 0) > 0) return { released: false, reason: "payment_in_flight" };
    if ((webhooks.data?.length ?? 0) > 0) return { released: false, reason: "webhook_seen" };

    // 4. Release, keyed to this actor and this exact order so no other row can go.
    const { error: deleteError, count } = await supabaseAdmin
      .from("commerce_welcome_claims")
      .delete({ count: "exact" })
      .eq("user_id", userId)
      .eq("order_id", data.order_id);
    if (deleteError) return { released: false, reason: "delete_failed" };
    return { released: (count ?? 0) > 0, reason: (count ?? 0) > 0 ? "released" : "no_claim_for_order" };
  });
