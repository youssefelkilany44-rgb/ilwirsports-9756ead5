import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";

// LES-only HitPay webhook. Receives payment request events, verifies the
// HitPay HMAC with the resolved salts, and flips ONLY LES orders
// (store_slug='littleegyptshop') matched by reference_number. ILWIR's own
// webhook route and fulfilment flow are untouched. Idempotent: replays and
// out-of-order deliveries never unset a paid order.

const LES_STORE_SLUG = "littleegyptshop";

function verifyHmac(payload: Record<string, string>, salt: string | null | undefined): boolean {
  if (typeof salt !== "string" || salt.length === 0) return false;
  const sig = payload.hmac;
  if (!sig) return false;
  const keys = Object.keys(payload).filter((k) => k !== "hmac").sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  const expected = createHmac("sha256", salt).update(src).digest("hex");
  try {
    return sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

export const Route = createFileRoute("/api/public/les-hitpay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { resolveWebhookSaltCandidates } = await import("@/lib/hitpay-runtime.server");
        const salts = await resolveWebhookSaltCandidates();
        if (!salts.length) return new Response("Not configured", { status: 500 });

        const text = await request.text();
        const params = new URLSearchParams(text);
        const payload: Record<string, string> = {};
        params.forEach((v, k) => { payload[k] = v; });

        if (!salts.some((salt) => verifyHmac(payload, salt.value))) {
          return new Response("Invalid signature", { status: 401 });
        }

        const reference = payload.reference_number;
        const status = payload.status;
        if (!reference || !status) return new Response("OK", { status: 200 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: order } = await supabaseAdmin
          .from("orders")
          .select("id, payment_method")
          .eq("id", reference)
          .eq("store_slug", LES_STORE_SLUG)
          .maybeSingle();
        // Not a LES order: acknowledge so HitPay does not retry ILWIR traffic here.
        if (!order) return new Response("OK", { status: 200 });

        const now = new Date().toISOString();
        if (status === "completed") {
          await supabaseAdmin.from("orders")
            .update({ payment_method: "paid" })
            .eq("id", order.id)
            .eq("store_slug", LES_STORE_SLUG)
            .neq("payment_method", "paid");
          await supabaseAdmin.from("les_payment_attempts")
            .update({ status: "completed", updated_at: now })
            .eq("order_id", order.id)
            .eq("status", "creating");
        } else if (status === "failed") {
          await supabaseAdmin.from("orders")
            .update({ payment_method: "failed" })
            .eq("id", order.id)
            .eq("store_slug", LES_STORE_SLUG)
            .eq("payment_method", "hitpay");
          await supabaseAdmin.from("les_payment_attempts")
            .update({ status: "failed", updated_at: now })
            .eq("order_id", order.id)
            .eq("status", "creating");
        }
        return new Response("OK", { status: 200 });
      },
    },
  },
});
