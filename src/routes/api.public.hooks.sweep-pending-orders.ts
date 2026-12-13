/**
 * Sweeper hook — flips stale `pending` orders to `abandoned`.
 *
 * WHAT WENT WRONG HERE, 2026-09-05 04:50:00 UTC
 * ---------------------------------------------
 * The docstring already promised "after 15 min with no succeeded payment".
 * The query never checked for a payment. It was:
 *
 *     .update({ status: "abandoned" }).eq("status", "pending").lt("created_at", cutoff)
 *
 * so it abandoned every stale pending order unconditionally. One run at
 * 2026-09-05T04:50:00.673805Z abandoned 20 orders in a single write, including
 * `f1787c52`, which has `payments.status = 'succeeded'` — a real, confirmed
 * HitPay payment. Also `de428eb9` and `22a49f6d`, both of which had a
 * signature-valid webhook that returned 200.
 *
 * That is the worst end state available: the customer paid, the webhook was
 * refused by the support-message trigger so the order stayed `pending`
 * (see 20260906030000), and then this sweeper cancelled the paid order and
 * released its stock. The money is real and the order is gone.
 *
 * The trigger bug is fixed. This one is independent of it and would still be
 * live: any webhook that is delayed, retried, or briefly failing for fifteen
 * minutes ends with a paid order cancelled. A sweeper must never be able to
 * cancel an order that somebody paid for.
 *
 * So the guard is now explicit and runs before the write. An order is
 * protected when EITHER
 *   - it has a payment row in a settled or under-review state, or
 *   - a webhook for it verified its signature and reported terminal success.
 * Either one alone is enough. They are separate signals precisely because the
 * outage proved they can disagree: `f1787c52` had a succeeded payment with a
 * pending order, and the 2026-09-02/03 orders had verified webhooks with no
 * payment row at all.
 *
 * The final UPDATE still carries `.eq("status", "pending")`, so an order that
 * becomes paid between the read and the write is not clobbered either.
 *
 * NOTE for the owner: STALE_AFTER_MIN is 15. For FPX and bank-transfer flows
 * that is short — a customer who takes twenty minutes in their banking app is
 * swept mid-payment. The guard above makes that recoverable rather than
 * destructive, but the window itself is a business decision and is left
 * unchanged here rather than altered quietly.
 *
 * Gated by `requireCronAuth` like other /api/public/hooks/* routes; pg_cron
 * pings every 10 min.
 *
 * Schedule (pg_cron):
 *   select cron.schedule(
 *     'sweep-pending-orders',
 *     '0,10,20,30,40,50 * * * *',
 *     $$select net.http_post(
 *       url := 'https://project--<id>.lovable.app/api/public/hooks/sweep-pending-orders',
 *       headers := jsonb_build_object(
 *         'Content-Type','application/json',
 *         'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='cron_secret')
 *       ),
 *       body := '{}'::jsonb
 *     );$$
 *   );
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const STALE_AFTER_MIN = 15;

/**
 * Payment states that mean "money may have moved". `pending_review` is included
 * on purpose: a DuitNow receipt is awaiting a human decision, and sweeping it
 * throws away the customer's proof of payment.
 *
 * Note there is no `paid` here: the payments enum is
 * pending | pending_review | failed | refunded | succeeded. `succeeded` is the
 * settled state. (tsc caught an earlier draft that guessed `paid` - it would
 * have compiled away to a value no row can ever hold.)
 */
const PROTECTED_PAYMENT_STATUSES = ["succeeded", "pending_review"] as const;

/** Webhook topics that assert the payment completed. */
const TERMINAL_SUCCESS_EVENTS = ["completed", "succeeded"];

async function handler({ request }: { request: Request }) {
  const unauth = await requireCronAuth(request);
  if (unauth) return unauth;

  const cutoff = new Date(Date.now() - STALE_AFTER_MIN * 60 * 1000).toISOString();

  // Bounded read: PostgREST caps a response at 1000 rows anyway, so an unbounded query
  // would be silently partial. Take the oldest 500 explicitly and say so in the response,
  // so a later reader never mistakes "swept 0" for "there was nothing to sweep".
  const CANDIDATE_CAP = 500;
  const { data: candidates, error: candidatesError } = await supabaseAdmin
    .from("orders")
    .select("id")
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(CANDIDATE_CAP);

  if (candidatesError) {
    return Response.json({ ok: false, error: candidatesError.message }, { status: 500 });
  }

  const candidateIds = (candidates ?? []).map((o: any) => o.id as string);
  if (candidateIds.length === 0) {
    return Response.json({ ok: true, swept: 0, protected: 0, cutoff });
  }

  const protectedIds = new Set<string>();

  // Signal 1: a payment row that means money may have moved.
  const { data: paidRows, error: paymentsError } = await supabaseAdmin
    .from("payments")
    .select("order_id, status")
    .in("order_id", candidateIds)
    .in("status", PROTECTED_PAYMENT_STATUSES);

  if (paymentsError) {
    // Fail closed. Sweeping without being able to see payments is exactly how
    // a paid order gets cancelled; doing nothing this cycle costs nothing.
    return Response.json(
      { ok: false, error: `payment guard unavailable, swept nothing: ${paymentsError.message}` },
      { status: 500 },
    );
  }
  for (const row of paidRows ?? []) protectedIds.add((row as any).order_id);

  // Signal 2: a verified webhook that reported terminal success. Independent of
  // signal 1 because the two demonstrably disagree.
  const { data: hookRows, error: hooksError } = await supabaseAdmin
    .from("webhook_events")
    .select("order_id, event_type, http_status, signature_valid")
    .in("order_id", candidateIds)
    .eq("signature_valid", true);

  if (hooksError) {
    return Response.json(
      { ok: false, error: `webhook guard unavailable, swept nothing: ${hooksError.message}` },
      { status: 500 },
    );
  }
  for (const row of hookRows ?? []) {
    const r = row as any;
    const topic = String(r.event_type ?? "").toLowerCase();
    if (!TERMINAL_SUCCESS_EVENTS.includes(topic)) continue;

    // The signature is what makes this claim trustworthy. http_status records how
    // OUR handler did, and the dangerous case is a verified payment our side failed
    // to finish - so a non-2xx here is a reason to protect the order, not to sweep it.
    protectedIds.add(r.order_id);

    const status = Number(r.http_status ?? 0);
    if (!(status >= 200 && status < 300)) {
      console.error("[sweep-pending-orders] protected an order with a verified terminal webhook we did not complete", {
        order_id: r.order_id,
        event_type: r.event_type,
        http_status: r.http_status,
      });
      try {
        const { notifyAdmins } = await import("@/lib/notify-admins.server");
        await notifyAdmins({
          title: "A paid order needs a human",
          body: "A verified payment webhook completed but our side did not. The order is protected from the sweeper.",
          url: "/admin/orders",
          dedupeKey: `sweep_protected:${r.order_id}`,
          event: "order_needs_review",
          source: "sweep-pending-orders",
        });
      } catch {
        // The protection above already happened; the alert is best-effort.
      }
    }
  }

  // Signal 3: a live provider payment page. A `ready` attempt means the user
  // opened HitPay and may still be inside their banking app — sweeping the
  // order at 15 min releases inventory mid-payment. Protect attempts touched
  // within the last hour (covers slow FPX/bank flows); truly dead attempts
  // age out and sweep normally next cycle.
  const attemptCutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data: attemptRows, error: attemptsError } = await supabaseAdmin
    .from("store_payment_attempts")
    .select("order_id")
    .in("order_id", candidateIds)
    .eq("state", "ready")
    .gte("updated_at", attemptCutoff);
  if (attemptsError) {
    return Response.json(
      { ok: false, error: `attempt guard unavailable, swept nothing: ${attemptsError.message}` },
      { status: 500 },
    );
  }
  for (const row of attemptRows ?? []) protectedIds.add((row as any).order_id);

  const sweepIds = candidateIds.filter((id) => !protectedIds.has(id));
  if (sweepIds.length === 0) {
    return Response.json({ ok: true, swept: 0, protected: protectedIds.size, cutoff });
  }

  const { data, error } = await supabaseAdmin
    .from("orders")
    .update({ status: "abandoned" as any })
    .in("id", sweepIds)
    // Re-checked at write time: an order that became paid between the read and
    // this update must not be swept.
    .eq("status", "pending")
    .select("id");

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  return Response.json({
    ok: true,
    swept: data?.length ?? 0,
    protected: protectedIds.size,
    cutoff,
    ...(candidateIds.length >= CANDIDATE_CAP
      ? { truncated: true, note: "candidate cap reached; more remain for the next cycle" }
      : {}),
  });
}

export const Route = createFileRoute("/api/public/hooks/sweep-pending-orders")({
  server: { handlers: { POST: handler, GET: handler } },
});
