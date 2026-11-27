/** Actual bounded queue and receipt projection; no raw recipient PII. */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getWishlistAlertStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context;
    await (await import("@/lib/staff-guard.server")).assertAdmin(userId);
    const { readWishlistAlertHealth } = await import("@/lib/wishlist-alert-health.server");
    return readWishlistAlertHealth();
  });
