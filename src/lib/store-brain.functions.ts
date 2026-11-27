/** Shared authenticated Store Brain dashboard entry point. The operational reader
 * keeps event values separate by currency and the reconciled finance authority separate. */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const getStoreBrainInsights = createServerFn({ method: "GET" })
 .middleware([requireSupabaseAuth])
 .inputValidator((data: { weeksAgo?: number } | undefined) => ({
   weeksAgo: Math.max(0, Math.min(3, Math.floor(data?.weeksAgo ?? 0))),
 }))
 .handler(async ({ context, data }) => {
   const {readStoreBrainInsights}=await import("@/lib/store-brain-insights.server");
   return readStoreBrainInsights(context.userId,data.weeksAgo);
 });
