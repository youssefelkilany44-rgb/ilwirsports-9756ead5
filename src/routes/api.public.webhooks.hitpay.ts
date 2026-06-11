import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

// HitPay HMAC: SHA256 over key=value& sorted alphabetically (excluding hmac field), key = salt
function verifyHmac(payload: Record<string, string>, salt: string): boolean {
  const sig = payload.hmac;
  if (!sig) return false;
  const keys = Object.keys(payload)
    .filter((k) => k !== "hmac")
    .sort();
  const src = keys.map((k) => `${k}${payload[k]}`).join("");
  const expected = createHmac("sha256", salt).update(src).digest("hex");
  try {
    return (
      sig.length === expected.length &&
      timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    );
  } catch {
    return false;
  }
}

export const Route = createFileRoute("/api/public/webhooks/hitpay")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const salt = process.env.HITPAY_SALT;
        if (!salt) return new Response("Not configured", { status: 500 });

        const ct = request.headers.get("content-type") || "";
        let payload: Record<string, string> = {};
        if (ct.includes("application/json")) {
          payload = await request.json();
        } else {
          const form = await request.formData();
          form.forEach((v, k) => {
            payload[k] = String(v);
          });
        }

        if (!verifyHmac(payload, salt)) {
          return new Response("Invalid signature", { status: 401 });
        }

        const orderId = payload.reference_number;
        const status = (payload.status || "").toLowerCase();
        const providerRef = payload.payment_request_id || payload.id;
        if (!orderId) return new Response("ok");

        const newPaymentStatus =
          status === "completed" || status === "succeeded"
            ? "succeeded"
            : status === "failed"
              ? "failed"
              : "pending";

        await supabaseAdmin
          .from("payments")
          .update({ status: newPaymentStatus })
          .eq("order_id", orderId)
          .eq("provider", "hitpay");

        if (newPaymentStatus === "succeeded") {
          const { data: order } = await supabaseAdmin
            .from("orders")
            .update({ status: "paid" })
            .eq("id", orderId)
            .select("user_id")
            .maybeSingle();
          if (order?.user_id) {
            try {
              const { notifyUsers } = await import("@/lib/notify.server");
              await notifyUsers({
                userIds: [order.user_id as string],
                category: "general",
                title: "Payment received ✅",
                body: "Your order is confirmed and being prepared.",
                url: "/orders",
                source: "webhooks.hitpay",
                event: "order_paid",
                dedupeKey: `order_paid:${orderId}`,
              });
            } catch (e) {
              console.warn("[hitpay] notify failed", (e as Error).message);
            }
          }
        } else if (newPaymentStatus === "failed") {
          await supabaseAdmin
            .from("orders")
            .update({ status: "cancelled" })
            .eq("id", orderId);
        }

        // log idempotency hint
        void providerRef;
        return new Response("ok");
      },
    },
  },
});
