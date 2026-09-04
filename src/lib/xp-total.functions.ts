import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readMyTotalXp } from "@/lib/xp-total";

/** Aggregate the authenticated caller's XP in Postgres without exposing rows to the browser. */
export const getMyTotalXp = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<number> => readMyTotalXp(context.supabase));
