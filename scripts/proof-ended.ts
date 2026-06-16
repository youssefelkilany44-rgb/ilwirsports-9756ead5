import { supabaseAdmin } from "@/integrations/supabase/client.server";
const USER_ID = "c4e67932-ac7a-4510-a21e-050992e5aaa7";
const { data: rows } = await supabaseAdmin
  .from("memberships")
  .select("id, tier, status, period_end")
  .eq("user_id", USER_ID)
  .in("status", ["expired", "cancelled", "past_due"])
  .order("period_end", { ascending: false, nullsFirst: false });
console.log("candidate rows:", rows);
const { data: tier } = await supabaseAdmin.rpc("get_active_membership_tier", { _user_id: USER_ID });
console.log("effective tier:", tier);
