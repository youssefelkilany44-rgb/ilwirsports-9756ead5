import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { maskEmail, maskPhone } from "./_mask";

export default defineTool({
  name: "get_my_account_contact_status",
  title: "Ask ILWIR: my contact status",
  description:
    "Return the signed-in user's own email + phone. Owner-only. Set reveal=true to see full values; default returns masked values plus verification state and the exact next step.",
  inputSchema: { reveal: z.boolean().default(false) },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ reveal }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const uid = ctx.getUserId() as string;
    const { data: p, error } = await sb
      .from("profiles")
      .select("phone, phone_verified_at")
      .eq("id", uid)
      .maybeSingle();
    if (error) return errorResult("Could not load your contact info.", "profile_read_failed");

    const rawEmail = ctx.getUserEmail?.() ?? null;
    const rawPhone = (p as any)?.phone ?? null;
    const phoneVerified = !!(p as any)?.phone_verified_at;

    const next = !rawPhone
      ? "Add phone"
      : !phoneVerified
        ? "Verify phone later"
        : !rawEmail
          ? "Add or confirm email"
          : "Complete profile";

    return jsonResult({
      email: {
        value: reveal ? rawEmail : maskEmail(rawEmail),
        present: !!rawEmail,
        // Supabase JWT claim doesn't expose verified state reliably — omit unless present in claims.
      },
      phone: {
        value: reveal ? rawPhone : maskPhone(rawPhone),
        present: !!rawPhone,
        verified: phoneVerified,
      },
      next_step: next,
    });
  },
});
