import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";

export const getFeedDiff=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {supabase,userId}=context;
 const r=await supabase.rpc("has_role",{_user_id:userId,_role:"admin"});
 if(r.error||!r.data)throw new Error("Admin access required");
 const {readFeedDiff}=await import("@/lib/store-feed-diff.server");
 return readFeedDiff();
});
