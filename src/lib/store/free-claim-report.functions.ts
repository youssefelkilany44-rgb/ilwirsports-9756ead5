import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
export const getFreeClaimSummary=createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
 .handler(async({context})=>(await import("./free-claim-report.server")).readFreeClaimSummary(context.userId));
