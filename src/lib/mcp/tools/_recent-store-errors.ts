import {z} from "zod";
import type {SupabaseClient} from "@supabase/supabase-js";
import {safeSource,safeRoute,safeText} from "./_safe-error-projection";
const errorRow=z.object({id:z.string().uuid(),message:z.string().nullable(),route:z.string().nullable(),source:z.string().nullable(),created_at:z.string().nullable(),last_seen_at:z.string().nullable(),occurrences:z.number().int().nonnegative().safe()});
const iso=(v:string|null)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
export const recentStoreErrorOutput={
 errors:z.array(z.object({id:z.string().uuid(),first_seen:z.string().datetime().nullable(),last_seen:z.string().datetime().nullable(),occurrences:z.number().int().nonnegative().safe(),source:z.string(),route:z.string(),message:z.string()}).strict()).max(100),
 has_more:z.boolean(),checked_at:z.string().datetime(),
 scope:z.literal("store_client_errors_only"),
};
export async function readRecentStoreErrors(sb:SupabaseClient,limit:number){
 const roots=["/store","/product","/products","/checkout","/admin/store","/feeds","/feed"];
 const filter=roots.flatMap(root=>["route.eq."+root,"route.like."+root+"/%","route.like."+root+"?%"]).join(",");
 const result=await sb.from("client_errors").select("id,message,route,source,created_at,last_seen_at,occurrences").or(filter).order("last_seen_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1);
 if(result.error)throw new Error("store_error_read_failed");
 const rows=errorRow.array().parse(result.data);
 return z.object(recentStoreErrorOutput).strict().parse({
  errors:rows.slice(0,limit).map(e=>({id:e.id,first_seen:iso(e.created_at),last_seen:iso(e.last_seen_at),occurrences:e.occurrences,source:safeSource(e.source),route:safeRoute(e.route),message:safeText(e.message)??"No safe message available."})),
  has_more:rows.length>limit,checked_at:new Date().toISOString(),scope:"store_client_errors_only",
 });
}
