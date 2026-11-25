import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,errorResult,jsonResult,supabaseServiceRole} from "./_admin";
import {validTimestamp} from "./_audit-page-cursor";
const flag=z.object({
 key:z.string().min(1).max(64),enabled:z.boolean(),status:z.string().max(64),
 title:z.string().nullable(),message:z.string().nullable(),updated_at:z.string().refine(validTimestamp),
}).strict();
const outputSchema={flags:z.array(flag).max(100),next_after_key:z.string().nullable(),has_more:z.boolean(),source:z.literal("feature_flags"),note:z.string()};
export default defineTool({
 name:"store_get_feature_flags",title:"Read authoritative feature flags",
 description:"Admin-only persisted feature flag listing with stable key pagination. Missing rows are not a universal default; read the relevant feature contract. No flag changes or rollout claims.",
 inputSchema:{limit:z.number().int().min(1).max(100).default(50),after_key:z.string().min(1).max(64).optional()},outputSchema,
 annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({limit,after_key},ctx)=>{
  if(!ctx.isAuthenticated()||!ctx.getUserId())return errorResult("Sign in first.","unauthenticated");
  const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{
   const size=limit??50;
   let q=supabaseServiceRole().from("feature_flags").select("key,enabled,status,title,message,updated_at").order("key",{ascending:true}).limit(size+1);
   if(after_key)q=q.gt("key",after_key);
   const {data,error}=await q;
   if(error)return errorResult("Could not load feature flags.","feature_flags_read_failed");
   const parsed=flag.array().max(size+1).safeParse(data);
   if(!parsed.success||new Set(parsed.data.map(f=>f.key)).size!==parsed.data.length)return errorResult("Could not verify feature flags.","backend_contract_error");
   const flags=parsed.data.slice(0,size),has_more=parsed.data.length>size;
   return jsonResult(z.object(outputSchema).strict().parse({flags,has_more,next_after_key:has_more?flags[flags.length-1].key:null,source:"feature_flags",note:"Persisted flags only; effective UI and rollout require separate verification."}));
  }catch{return errorResult("Could not load feature flags.","feature_flags_read_failed");}
 },
});
