import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Spec 015 T082 / FR-E01 — delivery & returns truth in `store_settings`.
 *
 * Reads are public (the text is rendered on the PDP, cart and the
 * /shipping-returns page). Writes are admin-only and go through the
 * `has_role` guard, mirroring `store-settings.functions.ts`.
 */

const LocaleTextSchema = z.record(z.string(), z.string()).nullable().optional();

export const getStoreTrustSettings = createServerFn({ method: "GET" }).handler(
  async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // `store_settings` ships in migration 20261003100000 (015 T010); the
    // generated client types have not been regenerated, so stay untyped
    // like `store-badges.server.ts` instead of fighting the schema cache.
    const { data } = await (supabaseAdmin as any)
      .from("store_settings")
      .select("delivery_window_text, returns_policy_text")
      .eq("id", true)
      .maybeSingle();
    return {
      delivery_window_text:
        (data?.delivery_window_text as Record<string, string> | null) ?? null,
      returns_policy_text:
        (data?.returns_policy_text as Record<string, string> | null) ?? null,
    };
  },
);

export const setStoreTrustSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {
    delivery_window_text?: Record<string, string> | null;
    returns_policy_text?: Record<string, string> | null;
  }) =>
    z
      .object({
        delivery_window_text: LocaleTextSchema,
        returns_policy_text: LocaleTextSchema,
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
    const { error } = await (supabase as any)
      .from("store_settings")
      .update({
        delivery_window_text: data.delivery_window_text ?? null,
        returns_policy_text: data.returns_policy_text ?? null,
        updated_by: userId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
