/**
 * A102 host-only Split-Halves editor. Additive/opt-in only.
 * Package price edits or enabling/disabling an existing session are refused
 * after player history/payments; optional per-segment minutes remain descriptive.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { splitHalvesConfigSchema } from "@/lib/sessions/split-halves";

const sessionIdSchema = z.object({ session_id: z.string().uuid() });
const saveSchema = sessionIdSchema.extend({
  config: splitHalvesConfigSchema.nullable(),
});

export const getHostedSplitHalvesSettings = createServerFn({method:"GET"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => sessionIdSchema.parse(input))
  .handler(async ({data,context}) => {
    const {userId} = context as {userId:string};
    const { loadHostedSplitHalvesForActor } = await import("@/lib/sessions/split-halves-edit.server");
    const state = await loadHostedSplitHalvesForActor(userId,data.session_id);
    return {
      config:state.config, started:state.started,
      hasHistory:state.hasHistory, hostingAvailable:state.hostingAvailable,
      canChangePackages:state.canChangePackages,
      // R163: Series-safe editing is unlocked per occurrence (strictly gated on started/hasHistory).
      recurrenceBlocked:false,
    };
  });

export const updateHostedSplitHalvesSettings = createServerFn({method:"POST"})
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => saveSchema.parse(input))
  .handler(async ({data,context}) => {
    const {userId,supabase} = context as {userId:string;supabase:any};
    const { saveHostedSplitHalvesForActor } = await import("@/lib/sessions/split-halves-edit.server");
    return saveHostedSplitHalvesForActor(userId,supabase,data);
  });
