import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { orderTimelineInput } from "./order-operational-timeline";
export const getOrderOperationalTimeline=createServerFn({method:"GET"}).middleware([requireSupabaseAuth])
 .inputValidator((raw:unknown)=>orderTimelineInput.parse(raw))
 .handler(async({data,context})=>{const m=await import("./order-operational-timeline.server");return m.readOrderOperationalTimeline(context.userId,data);});
