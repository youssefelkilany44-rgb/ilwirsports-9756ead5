/** Actual bounded queue and receipt projection; no raw recipient PII. */
import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {ADMIN_AUTHORITY_ROLES} from "@/lib/admin-authority-roles";
export const getWishlistAlertStats=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {supabase,userId}=context;
 const r=await supabase.from("user_roles").select("role").eq("user_id",userId).in("role",[...ADMIN_AUTHORITY_ROLES]);
 if(r.error||!r.data?.length)throw new Error("not_authorized");
 const {readWishlistAlertHealth}=await import("@/lib/wishlist-alert-health.server");
 return readWishlistAlertHealth();
});
