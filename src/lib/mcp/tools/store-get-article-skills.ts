import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,jsonResult,supabaseServiceRole} from "./_admin";
import {ARTICLE_SKILLS,ARTICLE_MODEL_REVIEW_SKILL} from "@/lib/article-skill-registry";
export default defineTool({
 name:"store_get_article_skills",title:"Article Brain: versioned skills and review receipts",
 description:"Admin only. Lists actual local executable Article Brain skills and bounded review receipts. Separate model review, not a human endorsement or public publication.",
 inputSchema:{limit:z.number().int().min(1).max(50).default(20)},annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
 handler:async({limit},ctx)=>{
 const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 const db=supabaseServiceRole();
 const [r,p]=await Promise.all([
 db.from("article_skill_receipts" as never).select("id,article_id,article_version,registry_version,state,attempts,created_at,finished_at,deterministic,review").order("created_at",{ascending:false}).limit(limit),
 db.from("omni_article_skill_policy" as never).select("enabled").eq("id",true).maybeSingle(),
 ]);
 return jsonResult({registry:[...ARTICLE_SKILLS,ARTICLE_MODEL_REVIEW_SKILL],database_gate:p.error||!p.data?"unavailable":(p.data as {enabled:boolean}).enabled?"enabled":"disabled",runtime_flag:process.env.ILWIR_ARTICLE_SKILL_REVIEW_ENABLED==="1",receipt_state:r.error?"unavailable":"readable",receipts:r.error?[]:r.data??[]},"article_skills");
 }
});
