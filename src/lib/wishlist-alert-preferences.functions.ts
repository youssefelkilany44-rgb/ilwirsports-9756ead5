import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
const prefsSchema = z
  .object({ back_in_stock: z.boolean(), price_drop: z.boolean(), low_stock: z.boolean() })
  .strict();
export const setMyWishlistAlertPreferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), preferences: prefsSchema }).strict().parse(d),
  )
  .handler(async ({ context, data }) => {
    const { userId } = context;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Per-item opt-in is explicit; global marketing consent is separate and not changed here.
    const prefs = { ...data.preferences, confirmed: true };
    const result = await supabaseAdmin
      .from("wishlists")
      .update({ alert_prefs: prefs })
      .eq("id", data.id)
      .eq("user_id", userId)
      .select("id,alert_prefs")
      .maybeSingle();
    if (result.error || !result.data) throw new Error("wishlist_preferences_not_saved");
    return { id: result.data.id, preferences: result.data.alert_prefs };
  });
