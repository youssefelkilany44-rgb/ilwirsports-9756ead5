import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, errorResult, jsonResult } from "./_admin";
import { maskEmail, maskPhone } from "./_mask";

export default defineTool({
  name: "admin_get_user_profile_support_view",
  title: "Admin: user profile (support view)",
  description:
    "Admin-only. Returns a support-safe profile view: identity, tier, verified, onboarding, joined sessions count, plus MASKED email + phone. Never returns full contact values.",
  inputSchema: {
    user_id: z.string().uuid().optional(),
    username: z.string().trim().min(1).optional(),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ user_id, username }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    if (!user_id && !username) return errorResult("Provide user_id or username.", "missing_input");

    const admin = supabaseServiceRole();
    let query = admin
      .from("profiles")
      .select(
        "id, username, display_name, city, gender, phone, phone_verified_at, display_tier, is_verified, onboarded, created_at",
      );
    query = user_id ? query.eq("id", user_id) : query.eq("username", username as string);
    const { data: p, error } = await query.maybeSingle();
    if (error) return errorResult("Could not load user profile.", "profile_read_failed");
    if (!p) return errorResult("User not found.", "not_found");

    // Email from auth.users
    let email: string | null = null;
    try {
      const { data: au } = await admin.auth.admin.getUserById((p as any).id);
      email = au?.user?.email ?? null;
    } catch {
      /* ignore */
    }

    // Joined sessions count (best effort)
    let joined = 0;
    try {
      const { count } = await admin
        .from("session_participants")
        .select("id", { count: "exact", head: true })
        .eq("user_id", (p as any).id);
      joined = count ?? 0;
    } catch {
      /* ignore */
    }

    return jsonResult({
      profile: {
        id: (p as any).id,
        username: (p as any).username,
        display_name: (p as any).display_name,
        city: (p as any).city,
        gender: (p as any).gender,
        tier: (p as any).display_tier,
        verified: !!(p as any).is_verified,
        onboarded: !!(p as any).onboarded,
        created_at: (p as any).created_at,
        joined_sessions: joined,
      },
      contact_masked: {
        email: maskEmail(email),
        phone: maskPhone((p as any).phone),
        phone_verified: !!(p as any).phone_verified_at,
      },
      note: "Contact values are masked here. For the full mobile number (with a WhatsApp link) use admin_user_contact_directory with a purpose — that lookup is audited.",
    });
  },
});
