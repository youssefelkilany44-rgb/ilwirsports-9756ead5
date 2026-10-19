/**
 * MCP wrapper — dispatches any Ask ILWIR registry action.
 *
 * One tool exposes the whole registry to ChatGPT so both surfaces stay in
 * lock-step: adding an action to the registry adds it here automatically.
 * The tool always returns a deep_link the client (ChatGPT) can hand the
 * user to resume in-app (e.g. start_walkthrough → /deep/walkthrough/...).
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "./_admin";
import { runAskAction, listActions, ASK_ACTIONS } from "@/lib/ask-ilwir/registry.server";

const actionIds = Object.keys(ASK_ACTIONS) as [string, ...string[]];

export default defineTool({
  name: "run_ask_action",
  title: "Ask ILWIR: run action",
  description:
    "Run a shared Ask ILWIR action (join_session, leave_session, update_profile_contact, start_walkthrough, find_sessions, my_profile_summary, plus staff-only store_draft_product, store_update_price_stock, store_publish_product). Mutating actions require confirm=true; unconfirmed calls return a structured preview. Staff store actions refuse non-staff callers. Every result includes a deep_link when the app can resume the flow.",
  inputSchema: {
    action: z.enum(actionIds).describe(`One of: ${actionIds.join(", ")}`),
    input: z
      .record(z.string(), z.any())
      .default({})
      .describe("Action-specific arguments; see list_ask_actions."),
  },
  annotations: { readOnlyHint: false, openWorldHint: false },
  handler: async ({ action, input }, ctx) => {
    const origin =
      process.env.PUBLIC_APP_ORIGIN ?? process.env.APP_ORIGIN ?? "https://ilwirsports.app";
    const sb = supabaseForUser(ctx);
    const result = await runAskAction(action, input, {
      supabase: sb,
      userId: ctx.isAuthenticated() ? (ctx.getUserId() as string) : null,
      appOrigin: origin,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      structuredContent: result as any,
      isError: !result.ok,
    };
  },
});

export const __actionCatalog = listActions;
