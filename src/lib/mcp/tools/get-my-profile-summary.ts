import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_profile_summary",
  title: "Ask ILWIR: my profile",
  description: "Return a friendly summary of the signed-in player's ILWIR profile: username, display name, city, tier, verified status, and onboarding status.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb
      .from("profiles")
      .select("id, username, display_name, avatar_url, city, display_tier, is_verified, onboarded")
      .eq("id", ctx.getUserId())
      .maybeSingle();
    if (error) return errorResult("Could not load your profile right now.", "profile_read_failed");
    return jsonResult({ profile: data ?? null, next_action: data?.onboarded ? "Explore sessions near you." : "Finish onboarding to unlock ILWIR." });
  },
});
