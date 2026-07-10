/**
 * Server function that runs any Ask ILWIR registry action for the signed-in
 * user. The in-app pill and the MCP `run_ask_action` tool go through the
 * same registry — so both surfaces enforce the same schemas, confirm gating,
 * and deep links.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runAskAction, ASK_ACTIONS, listActions } from "./registry";

const InputSchema = z.object({
  action: z.string().min(1),
  input: z.record(z.string(), z.any()).default({}),
});

export const runAskActionFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => InputSchema.parse(data))
  .handler(async ({ data, context }) => {
    const origin = process.env.PUBLIC_APP_ORIGIN ?? "https://ilwirsports.app";
    const result = await runAskAction(data.action, data.input, {
      supabase: (context as any).supabase,
      userId: (context as any).userId ?? null,
      appOrigin: origin,
    });
    return result as { ok: boolean; code?: string; message?: string; data?: unknown; deep_link?: string | null; preview?: { will_happen: string[]; next_step: string } | null };
  });

export const listAskActionsFn = createServerFn({ method: "GET" }).handler(async () => {
  return { actions: listActions(), ids: Object.keys(ASK_ACTIONS) };
});
