import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Customer read only. The verified session is the sole source of account identity. */
export const getMyClaimRewardStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { readFreeRewardQuote } = await import("./free-reward-quote.server");
    return readFreeRewardQuote(supabaseAdmin, context.userId);
  });
