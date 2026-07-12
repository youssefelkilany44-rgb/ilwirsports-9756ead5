import { supabaseAdmin } from "@/integrations/supabase/client.server";
const USER_ID = "c4e67932-ac7a-4510-a21e-050992e5aaa7";
// Restore pro membership for 30 days, auto-renew on
const period_start = new Date().toISOString();
const period_end = new Date(Date.now() + 30 * 86400_000).toISOString();
const { data, error } = await supabaseAdmin
  .from("memberships")
  .update({
    status: "active",
    period_start,
    period_end,
    cancel_at_period_end: false,
    renewal_reminder_period_end: null,
  })
  .eq("user_id", USER_ID)
  .eq("tier", "pro")
  .select();
console.log("restored:", data, error);
// Mark plus row stays expired (don't double-grant)
const { data: t } = await supabaseAdmin.rpc("get_active_membership_tier", { _user_id: USER_ID });
console.log("effective tier:", t);
