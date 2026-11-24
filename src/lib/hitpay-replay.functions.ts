import { resolveWebhookSaltCandidates } from "@/lib/hitpay-runtime.server";
/**
 * Admin-only: replay a HitPay `completed` webhook for an existing order.
 *
 * Why this exists: the existing `hitpay-simulator.functions.ts` only flips
 * `orders.status` and notifies — it bypasses HMAC verification, the
 * idempotency gate, and the flex-entry activation chain in the real webhook
 * handler. That makes it useless for proving end-to-end webhook safety.
 *
 * This function builds the real HitPay payload shape, signs it server-side
 * with `HITPAY_SALT` (so the salt NEVER leaves the server), and POSTs it to
 * the public webhook endpoint exactly like HitPay would. Run it twice to
 * prove idempotency (second call returns `duplicate ignored`, no new rows).
 *
 * Admin-gated. Never expose without `has_role(admin)` check.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function signHitpayPayload(payload: Record<string, string>, salt: string): Promise<string> {
  // Mirror verifyHmac in the webhook handler: sorted key+value concat, HMAC-SHA256, salt as key.
  // Dynamic import: `require` does not exist in the workerd server runtime.
  const { createHmac } = await import("node:crypto");
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  return createHmac("sha256", salt).update(src).digest("hex");
}

export const replayHitpayCompletedWebhook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { orderId: string; status?: "completed" | "failed" }) =>
    z
      .object({
        orderId: z.string().uuid(),
        status: z.enum(["completed", "failed"]).default("completed"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Forbidden");

    // Sign with the salt the webhook actually VERIFIES with. Reading
    // process.env.HITPAY_SALT meant that after the live cutover this admin
    // recovery tool would sign replays the handler rejects — the tool failing
    // precisely when an incident makes it necessary.
    // C2-05: the same candidate list the webhook verifies with (Vault first, then env).
    const salt = (await resolveWebhookSaltCandidates())[0]?.value;
    if (!salt) throw new Error("No HitPay webhook salt is configured on the server for the current mode.");

    const origin =
      process.env.PUBLIC_APP_ORIGIN ||
      process.env.VITE_PUBLIC_APP_ORIGIN ||
      "http://localhost:8080";

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Look up the payment so we can replay with a real provider_ref. If no
    // payment row exists yet (pending order with no payment record), fall
    // back to a synthesized ref keyed off the order id so the idempotency
    // table still gets a deterministic key.
    const { data: payment } = await supabaseAdmin
      .from("payments")
      .select("id, provider_ref")
      .eq("order_id", data.orderId)
      .eq("provider", "hitpay")
      .maybeSingle();

    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("total_cents, currency")
      .eq("id", data.orderId)
      .maybeSingle();

    const paymentRequestId =
      payment?.provider_ref || `replay_${data.orderId.replace(/-/g, "").slice(0, 16)}`;

    const amountStr = order ? (Number((order as any).total_cents ?? 0) / 100).toFixed(2) : "0.00";

    const payload: Record<string, string> = {
      payment_id: paymentRequestId,
      payment_request_id: paymentRequestId,
      reference_number: data.orderId,
      status: data.status,
      amount: amountStr,
      currency: String((order as any)?.currency ?? "SGD"),
    };
    payload.hmac = await signHitpayPayload(payload, salt);

    const url = `${origin.replace(/\/+$/, "")}/api/public/webhooks/hitpay`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    return {
      ok: res.ok,
      http_status: res.status,
      body: text,
      payment_request_id: paymentRequestId,
      order_id: data.orderId,
      target_url: url,
    };
  });
