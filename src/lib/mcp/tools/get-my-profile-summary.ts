import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

export default defineTool({
  name: "get_my_profile_summary",
  title: "Ask ILWIR: my profile summary",
  description:
    "Warm summary of the signed-in player's ILWIR profile — identity, contact status (present/verified only, no full values), onboarding, tier, and the single next action to take.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const uid = ctx.getUserId() as string;
    const { data: p, error } = await sb
      .from("profiles")
      .select(
        "id, username, display_name, avatar_url, city, gender, phone, phone_verified_at, display_tier, is_verified, onboarded",
      )
      .eq("id", uid)
      .maybeSingle();
    if (error) return errorResult("Could not load your profile.", "profile_read_failed");

    const emailFromClaim = ctx.getUserEmail?.() ?? null;
    const hasPhone = !!(p as any)?.phone;
    const phoneStatus = !hasPhone
      ? "missing"
      : (p as any).phone_verified_at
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
              : !(p as any).gender
                ? "Complete your profile (gender helps match sessions)."
                : "Explore sessions near you.";

    return jsonResult({
      profile: {
        username: (p as any)?.username ?? null,
        display_name: (p as any)?.display_name ?? null,
        avatar_url: (p as any)?.avatar_url ?? null,
        city: (p as any)?.city ?? null,
        gender: (p as any)?.gender ?? null,
        tier: (p as any)?.display_tier ?? null,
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
