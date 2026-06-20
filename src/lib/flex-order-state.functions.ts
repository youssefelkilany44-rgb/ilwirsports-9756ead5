/**
 * markFlexOrderState — flip a still-pending flex-entry order to
 * `abandoned` (user closed the embedded HitPay drop-in without paying)
 * or `failed` (HitPay iframe surfaced an error). Owner-scoped + only
 * transitions from `pending` to avoid clobbering rows the webhook has
 * already marked `paid`.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const markFlexOrderState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        order_id: z.string().uuid(),
        state: z.enum(["abandoned", "failed"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    const { data: order } = await supabase
      .from("orders")
      .select("id, status, user_id")
      .eq("id", data.order_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!order || order.status !== "pending") {
      return { ok: true, changed: false as const };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin
      .from("orders")
      .update({ status: data.state as any })
      .eq("id", data.order_id)
      .eq("status", "pending");

    // If payment row exists and is still pending, mark it failed when the
    // user reported a hard error (abandoned leaves the payment as-is so
    // late webhooks can still reconcile).
    if (data.state === "failed") {
      await supabaseAdmin
        .from("payments")
        .update({ status: "failed" })
        .eq("order_id", data.order_id)
        .eq("status", "pending");
    }

    return { ok: true, changed: true as const };
  });
