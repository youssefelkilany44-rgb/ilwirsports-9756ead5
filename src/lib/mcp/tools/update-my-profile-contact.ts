import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";

const ALLOWED_GENDERS = ["male", "female"] as const;

export default defineTool({
  name: "update_my_profile_contact",
  title: "Ask ILWIR: update my contact info (with confirmation)",
  description:
    "Update the signed-in player's phone, gender, or city. Runs in preview mode by default; pass confirm=true to write. Phone is normalized to E.164 and, if changed, phone verification is reset. No silent writes.",
  inputSchema: {
    phone: z.string().trim().optional().nullable(),
    gender: z.enum(ALLOWED_GENDERS).optional().nullable(),
    city: z.string().trim().max(120).optional().nullable(),
    confirm: z.boolean().default(false),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async ({ phone, gender, city, confirm }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const uid = ctx.getUserId() as string;

    const [{ data: publicRow, error: publicError }, { data: privateRows, error: privateError }] =
      await Promise.all([
        sb.from("profiles").select("city").eq("id", uid).maybeSingle(),
        sb.rpc("get_my_profile_sensitive_fields"),
      ]);
    const privateRow = Array.isArray(privateRows) ? privateRows[0] : privateRows;
    const current = publicRow ? { ...publicRow, ...privateRow } : null;
    if (publicError || privateError || !current)
      return errorResult("Could not load your profile.", "profile_read_failed");

    const warnings: string[] = [];
    const updates: Record<string, unknown> = {};

    // Phone
    if (phone !== undefined) {
      if (phone === null || phone === "") {
        updates.phone = null;
      } else {
        const norm = normalizeToE164(phone);
        if (!norm.ok) return errorResult(describeNormalizeError(norm), "invalid_phone");
        updates.phone = norm.e164;
        if ((current as any).phone !== norm.e164) {
          if ((current as any).phone_verified_at)
            warnings.push("Phone verification will be reset — you'll need to re-verify.");
        }
      }
    }

    // Gender
    if (gender !== undefined) {
      if (gender !== null && !ALLOWED_GENDERS.includes(gender)) {
        return errorResult("Gender must be male, female, or null.", "invalid_gender");
      }
      updates.gender = gender;
    }

    // City
    if (city !== undefined) {
      updates.city = city && city.length > 0 ? city : null;
    }

    if (Object.keys(updates).length === 0) {
      return errorResult("Nothing to update — pass phone, gender, or city.", "no_changes");
    }

    if (!confirm) {
      return jsonResult({
        preview: true,
        current: current,
        proposed_changes: updates,
        warnings,
        next_step: "Re-run with confirm=true to apply this update.",
      });
    }

    const { data: updated, error: updErr } = await sb
      .from("profiles")
      .update(updates)
      .eq("id", uid)
      .select("city")
      .maybeSingle();
    if (updErr)
      return errorResult("Could not update your profile right now.", "profile_update_failed");

    return jsonResult({
      updated: true,
      changes_applied: updates,
      profile: { ...updated, ...updates },
      warnings,
    });
  },
});
