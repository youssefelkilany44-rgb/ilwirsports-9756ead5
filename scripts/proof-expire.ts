import { supabaseAdmin } from "@/integrations/supabase/client.server";
const USER_ID = "c4e67932-ac7a-4510-a21e-050992e5aaa7";
const { data, error } = await supabaseAdmin
  .from("memberships")
  .update({ period_end: new Date(Date.now() - 86400_000).toISOString(), status: "expired" })
  .eq("user_id", USER_ID)
  .select("id, tier, status, period_end");
console.log("expired:", data, error);
const { data: tier } = await supabaseAdmin.rpc("get_active_membership_tier", { _user_id: USER_ID });
console.log("effective tier:", tier);
