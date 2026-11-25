import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { pushApprovalInput } from "@/lib/push-campaign-approval-policy";

export const approvePushCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => pushApprovalInput.parse(raw))
  .handler(async ({ context, data }) => {
    if (!context.userId) throw new Error("Forbidden");
    let admin = false;
    for (const role of ADMIN_AUTHORITY_ROLES) {
      const result = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: role });
      if (result.error) throw new Error("Role check failed.");
      if (result.data === true) { admin = true; break; }
    }
    if (!admin) throw new Error("Forbidden");
    const { runPushCampaignApproval } = await import("@/lib/push-campaign-approval.server");
    return runPushCampaignApproval(context.userId, data);
  });
