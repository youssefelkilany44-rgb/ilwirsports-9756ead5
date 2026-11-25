import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult } from "./_admin";
import { contactField,checkedCustomerResult } from "./_customer-read-contracts";
const outputSchema={email:contactField,phone:contactField.extend({verified:z.boolean()}),next_step:z.string()};
import { maskEmail, maskPhone } from "./_mask";

export default defineTool({
  name: "get_my_account_contact_status",
  title: "Ask ILWIR: my contact status",
  description:
    "Return the signed-in user's own email + phone. Owner-only. Set reveal=true to see full values; default returns masked values plus verification state and the exact next step.",
  inputSchema: { reveal: z.boolean().default(false) },outputSchema,
  annotations: {
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ reveal }, ctx) => {
    if (!ctx.isAuthenticated()||!ctx.getUserId()) return errorResult("Please sign in first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const { data, error } = await sb.rpc("get_my_profile_sensitive_fields");
    if (error) return errorResult("Could not load your contact info.", "profile_read_failed");
    const p = Array.isArray(data) ? data[0] : data;

    const rawEmail = ctx.getUserEmail?.() ?? null;
    const rawPhone = (p as any)?.phone ?? null;
    if((rawPhone!==null&&typeof rawPhone!=="string")||(rawEmail!==null&&typeof rawEmail!=="string"))
      return errorResult("Could not verify the contact response.","backend_contract_error");
    const verification=z.string().datetime({offset:true}).nullable().safeParse(p?.phone_verified_at??null);
    if(!verification.success)return errorResult("Could not verify the contact response.","backend_contract_error");
    const phoneVerified = !!rawPhone&&verification.data!==null;

    const next = !rawPhone
      ? "Add phone"
      : !phoneVerified
        ? "Verify phone later"
        : !rawEmail
          ? "Add or confirm email"
          : "Complete profile";

    return checkedCustomerResult(outputSchema,{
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
