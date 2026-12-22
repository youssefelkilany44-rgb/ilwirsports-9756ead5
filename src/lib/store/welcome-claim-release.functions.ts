import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * The shopper pressed "Checkout new items": an explicit act of abandonment of the
 * order parked in this browser. A 10% first-purchase welcome claim can still be
 * sitting on that unpaid order, and until it is gone the new checkout is quoted
 * the full price.
 *
 * This releases it, once, for that one order, and only when the order is one the
 * sweeper itself would abandon right now. The conditions below are copied from
 * public.release_expired_reservations() rather than re-invented: it is the same
 * test the database already applies, asked at the moment the shopper says they
 * are done with the old order instead of at the next sweep.
 *
 * Nothing else changes. No view, no trigger, no change to either finalizer, and
 * no grant is widened: service_role already holds ALL on the claims table
 * (20260906110000_commerce_quote_snapshot.sql:14).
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

    // 2. The order must be one the sweeper would abandon right now: still pending,
    //    and past the reservation it was given.
    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id,user_id,status,reservation_expires_at")
      .eq("id", data.order_id)
      .maybeSingle();
    if (orderError) return { released: false, reason: "order_read_failed" };
    const row = order as { user_id?: string | null; status?: string | null; reservation_expires_at?: string | null } | null;
    if (!row || row.user_id !== userId) return { released: false, reason: "no_order_for_actor" };
    if (row.status !== "pending") return { released: false, reason: "not_pending" };
    const expiresAt = row.reservation_expires_at ? Date.parse(row.reservation_expires_at) : NaN;
    if (!Number.isFinite(expiresAt) || expiresAt > Date.now()) return { released: false, reason: "reservation_live" };

    // 3. The same three protections release_expired_reservations applies. While
    //    any of them holds, the shopper may still be mid-payment and the claim
    //    stays where it is.
    const cutoff = new Date(Date.now() - 60 * 60_000).toISOString();
    const [payments, webhooks, attempts] = await Promise.all([
      supabaseAdmin.from("payments").select("id").eq("order_id", data.order_id)
        .in("status", ["succeeded", "pending_review"]).limit(1),
      supabaseAdmin.from("webhook_events").select("id").eq("order_id", data.order_id)
        .eq("signature_valid", true).limit(1),
      supabaseAdmin.from("store_payment_attempts").select("id").eq("order_id", data.order_id)
        .eq("state", "ready").gt("updated_at", cutoff).limit(1),
    ]);
    if (payments.error || webhooks.error || attempts.error) return { released: false, reason: "evidence_read_failed" };
    if ((payments.data?.length ?? 0) > 0) return { released: false, reason: "payment_in_flight" };
    if ((webhooks.data?.length ?? 0) > 0) return { released: false, reason: "webhook_seen" };
    if ((attempts.data?.length ?? 0) > 0) return { released: false, reason: "attempt_recent" };

    // 4. Release, keyed to this actor and this exact order so no other row can go.
    const { error: deleteError, count } = await supabaseAdmin
      .from("commerce_welcome_claims")
      .delete({ count: "exact" })
      .eq("user_id", userId)
      .eq("order_id", data.order_id);
    if (deleteError) return { released: false, reason: "delete_failed" };
    return { released: (count ?? 0) > 0, reason: (count ?? 0) > 0 ? "released" : "no_claim_for_order" };
  });
