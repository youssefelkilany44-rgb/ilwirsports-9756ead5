/**
 * Server function that runs any Ask ILWIR registry action for the signed-in
 * user. The in-app pill and the MCP `run_ask_action` tool go through the
 * same registry — so both surfaces enforce the same schemas, confirm gating,
 * and deep links.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { runAskAction, ASK_ACTIONS, listActions, recipeGroups } from "./registry.server";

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
    // Serialize through JSON to satisfy TanStack's structural return type.
    return JSON.parse(JSON.stringify(result)) as Record<string, {}>;
  });

export const listAskActionsFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    // Staff-only actions stay hidden from non-staff listings. Execute
    // re-checks independently, so this filter is UX, not the boundary.
    let staff = false;
    for (const role of ["admin", "super_admin", "store_manager"] as const) {
      const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
      if (data === true) {
        staff = true;
        break;
      }
    }
    const actions = listActions(staff);
    return {
      actions,
      ids: actions.map((a) => a.id),
      // 026 T047: the same actions, grouped by the task a player is doing.
      // Display only — execute re-checks every role independently.
      groups: recipeGroups(staff),
    };
  });
