import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, errorResult, jsonResult } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

const ALLOWED_GENDERS = ["male", "female"] as const;

export default defineTool({
  name: "admin_update_user_profile_support",
  title: "Admin: update user profile (support)",
  description:
    "Admin-only. Update a user's safe support fields (display_name, username, city, gender, onboarded). Never touches email/password/phone. confirm=true required. Every write is audited.",
  inputSchema: {
    user_id: z.string().uuid(),
    display_name: z.string().trim().max(120).optional().nullable(),
    username: z.string().trim().min(2).max(60).optional().nullable(),
    city: z.string().trim().max(120).optional().nullable(),
    gender: z.enum(ALLOWED_GENDERS).optional().nullable(),
    onboarded: z.boolean().optional(),
    reason: z.string().trim().min(3).max(500),
    confirm: z.boolean().default(false),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (
    { user_id, display_name, username, city, gender, onboarded, reason, confirm },
    ctx,
  ) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);

    const admin = supabaseServiceRole();
    const patch: Record<string, unknown> = {};
    if (display_name !== undefined) patch.display_name = display_name;
    if (username !== undefined) patch.username = username;
    if (city !== undefined) patch.city = city;
    if (gender !== undefined) patch.gender = gender;
    if (onboarded !== undefined) patch.onboarded = onboarded;
    if (Object.keys(patch).length === 0)
      return errorResult("Provide at least one field to update.", "no_changes");

    const { data: before } = await admin
      .from("profiles")
      .select("display_name, username, city, gender, onboarded")
      .eq("id", user_id)
      .maybeSingle();
    if (!before) return errorResult("User not found.", "not_found");

    if (!confirm) {
      return jsonResult({
        preview: true,
        user_id,
        before,
        proposed_changes: patch,
        reason,
        next_step: "Re-run with confirm=true to apply.",
      });
    }

    const { data: after, error } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", user_id)
      .select("display_name, username, city, gender, onboarded")
      .maybeSingle();
    if (error) return errorResult("Update failed — refusing to hide the reason.", "update_failed");

    await logAdminMutation(admin, g.userId, "profile.support_update", {
      tool: "admin_update_user_profile_support",
      table: "profiles",
      patch,
      rowCount: 1,
      extra: { user_id, reason, before },
    });

    return jsonResult({ updated: true, user_id, before, after, reason });
  },
});
