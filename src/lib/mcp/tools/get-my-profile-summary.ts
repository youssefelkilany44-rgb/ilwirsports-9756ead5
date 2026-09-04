import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_profile_summary",
  title: "Ask ILWIR: my profile summary",
  description:
    "Warm summary of the signed-in player's ILWIR profile — identity, contact status (present/verified only, no full values), onboarding, tier, and the single next action to take.",
  inputSchema: {},
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const uid = ctx.getUserId() as string;
    const [
      { data: p, error },
      { data: privateRows, error: privateError },
      { data: tierData, error: tierError },
    ] = await Promise.all([
      sb
        .from("profiles")
        .select("id, username, display_name, avatar_url, city, is_verified, onboarded")
        .eq("id", uid)
        .maybeSingle(),
      sb.rpc("get_my_profile_sensitive_fields"),
      sb.rpc("get_active_membership_tier", { _user_id: uid }),
    ]);
    if (error || privateError || tierError)
      return errorResult("Could not load your profile.", "profile_read_failed");
    const privateRow = Array.isArray(privateRows) ? privateRows[0] : privateRows;

    const emailFromClaim = ctx.getUserEmail?.() ?? null;
    const hasPhone = !!privateRow?.phone;
    const phoneStatus = !hasPhone
      ? "missing"
      : privateRow?.phone_verified_at
        ? "verified"
        : "unverified";
    const emailStatus = emailFromClaim ? "present" : "missing";

    const next = !p
      ? "Finish onboarding to unlock ILWIR."
      : !(p as any).onboarded
        ? "Finish onboarding."
        : !hasPhone
          ? "Add your phone number to get session reminders."
          : phoneStatus === "unverified"
            ? "Verify your phone later (optional)."
            : !(p as any).city
              ? "Add your city so we can find sessions near you."
              : !privateRow?.gender
                ? "Complete your profile (gender helps match sessions)."
                : "Explore sessions near you.";

    return jsonResult({
      profile: {
        username: (p as any)?.username ?? null,
        display_name: (p as any)?.display_name ?? null,
        avatar_url: (p as any)?.avatar_url ?? null,
        city: (p as any)?.city ?? null,
        gender: privateRow?.gender ?? null,
        tier: (tierData as string | null) ?? null,
        verified: !!(p as any)?.is_verified,
        onboarded: !!(p as any)?.onboarded,
      },
      contact_status: {
        phone: phoneStatus,
        email: emailStatus,
      },
      next_action: next,
    });
  },
});
