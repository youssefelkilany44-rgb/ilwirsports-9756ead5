import {createServerFn} from "@tanstack/react-start";
import {requireSupabaseAuth} from "@/integrations/supabase/auth-middleware";
import {freeRewardReadSchema,freeRewardCommandSchema} from "./free-reward-policy";
export const getFreeProductRewardPolicy=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).inputValidator((raw:unknown)=>freeRewardReadSchema.parse(raw)).handler(async({data,context})=>(await import("./free-reward-policy.server")).getFreeRewardPolicy(context.userId,data));
export const manageFreeProductRewardPolicy=createServerFn({method:"POST"}).middleware([requireSupabaseAuth]).inputValidator((raw:unknown)=>freeRewardCommandSchema.parse(raw)).handler(async({data,context})=>(await import("./free-reward-policy.server")).manageFreeRewardPolicy(context.userId,data));
export const getMyFreeProductReward=createServerFn({method:"GET"}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
 return (await import("./free-reward-quote.server")).readFreeRewardQuote(supabaseAdmin as any,context.userId);
});
