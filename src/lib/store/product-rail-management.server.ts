import {createHash} from "node:crypto";
import {assertStaff,STORE_WRITE_ROLES} from "@/lib/staff-guard.server";
import {supabaseRuntimeDb,resolvePaymentRailSettings} from "@/lib/hitpay-runtime.server";
import {canonicalJson} from "@/lib/store/mutation-protocol.server";
import {issueConfirmToken,verifyConfirmToken} from "@/lib/mcp/tools/_confirm-token";
import {z} from "zod";
import {productRailViewSchema,productRailCommandSchema,productRailResultSchema,railFlagsSchema,productRailDiagnostics,productRailBlockers,type RailFlags,type ProductRailCommand,type ProductRailView} from "./product-rail-policy";
const TOOL="admin_set_product_payment_rails";
const db=supabaseRuntimeDb();
const snapshotSchema=productRailViewSchema.omit({rails:true});
const hash=(x:unknown)=>createHash("sha256").update(canonicalJson(x)).digest("hex");
async function snapshot(id:string){
 const r=await db.rpc("admin_product_rail_snapshot_v1",{p_product_id:id});
 if(r.error||!r.data)throw new Error("Product rail revision unavailable; reload after the required migration.");
 return snapshotSchema.parse(r.data);
}
async function readView(id:string,saved?:RailFlags){
 const before=await snapshot(id);
 const settings=await resolvePaymentRailSettings();
 const after=await snapshot(id);
 if(before.revision!==after.revision||before.configuration_revision!==after.configuration_revision)throw new Error("Product or payment settings changed; refresh.");
 const preferences=saved??before.saved;
 const enabled={hitpay:settings.hitpayEnabled,whatsapp:settings.whatsappEnabled,duitnow:settings.duitnowEnabled};
 const configured={hitpay:settings.hitpayConfigured,whatsapp:settings.whatsappConfigured,duitnow:settings.duitnowConfigured};
 return productRailViewSchema.parse({...before,saved:preferences,rails:productRailDiagnostics({...before,saved:preferences,enabled,configured,domainRules:settings.domainRules})});
}
export async function readProductRailManagement(actor:string,id:string){
 await assertStaff(actor,STORE_WRITE_ROLES);return readView(z.string().uuid().parse(id));
}
function fingerprint(input:{product_id:string;payment_rails:RailFlags;revision:string;configuration_revision:string}){
 return hash(input);
}
export async function manageProductRails(actor:string,raw:unknown,scope:"single"|"bulk"="single"){
 const tool=scope==="bulk"?"store_bulk_product_payment_rails":TOOL;
 await assertStaff(actor,STORE_WRITE_ROLES);
 const input=productRailCommandSchema.parse(raw);
 if(!input.confirm_token){
  if(input.revision||input.configuration_revision)throw new Error("Preview must not include a revision.");
  const current=await readView(input.product_id),proposed=await readView(input.product_id,input.payment_rails);
  if(current.revision!==proposed.revision||current.configuration_revision!==proposed.configuration_revision)throw new Error("Settings changed; preview again.");
  if(scope==="bulk"){
    const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
    const {merchantBulkRailEligible}=await import("./merchant-product-index");
    const {data,error}=await supabaseAdmin.from("products").select("id,title,slug,status,is_active,catalog_visible,archived_at,is_qa_fixture").eq("id",input.product_id).maybeSingle();
    if(error||!data||!merchantBulkRailEligible(data))throw new Error("Product is not eligible for bulk changes.");
    const checked=await snapshot(input.product_id);
    if(checked.revision!==current.revision||checked.configuration_revision!==current.configuration_revision)throw new Error("Product or configuration changed; preview again.");
  }
  const fp=fingerprint({product_id:input.product_id,payment_rails:input.payment_rails,revision:current.revision,configuration_revision:current.configuration_revision});
  return productRailResultSchema.parse({state:"preview",current,proposed,blockers:productRailBlockers(proposed),
   confirm_token:issueConfirmToken({actorId:actor,tool,target:input.product_id,fingerprint:fp})});
 }
 if(!input.revision||!input.configuration_revision)throw new Error("Preview revision required.");
 const fp=fingerprint({product_id:input.product_id,payment_rails:input.payment_rails,revision:input.revision,configuration_revision:input.configuration_revision});
 const verified=verifyConfirmToken({token:input.confirm_token,actorId:actor,tool,target:input.product_id,fingerprint:fp});
 if(!verified.ok)throw new Error(verified.code);
 const key=hash({actor,nonce:verified.nonce});
 const current=await snapshot(input.product_id);
 let allowed:RailFlags={hitpay:false,whatsapp:false,duitnow:false};
 if(current.revision===input.revision&&current.configuration_revision===input.configuration_revision){
  const proposed=await readView(input.product_id,input.payment_rails);
  if(proposed.revision!==input.revision||proposed.configuration_revision!==input.configuration_revision)throw new Error("Settings changed; preview again.");
  const blockers=productRailBlockers(proposed);if(blockers.length)throw new Error(blockers.join(" "));
  allowed=railFlagsSchema.parse(Object.fromEntries(proposed.rails.map(r=>[r.rail,r.effective])));
 }
 const result=await db.rpc("admin_confirm_product_payment_rails_v1",{p_actor:actor,p_product_id:input.product_id,p_rails:input.payment_rails,
  p_revision:input.revision,p_configuration_revision:input.configuration_revision,p_key:key,p_effective:allowed});
 if(result.error)throw new Error("Product payment rail confirmation refused; reload and reconcile the prior receipt.");
 const receipt=z.object({audit_id:z.string().uuid(),replayed:z.boolean(),revision:z.string()}).parse(result.data);
 let read_back:"verified"|"superseded"|"unavailable"="unavailable";
 try{const v=await readView(input.product_id);read_back=v.revision===receipt.revision&&canonicalJson(v.saved)===canonicalJson(input.payment_rails)?"verified":"superseded";}
 catch{console.warn("Product rail receipt committed; read-back unavailable.");}
 return productRailResultSchema.parse({state:"confirmed",audit_id:receipt.audit_id,replayed:receipt.replayed,read_back});
}


/** Bulk is intentionally a series of independently signed, audited operations.
 * No all-or-nothing claim and no invisible retry with a new operation key. */
export async function manageBulkProductRails(actor:string,raw:unknown){
 const {bulkProductRailInput,bulkProductRailResult}=await import("./product-rail-policy");
 await assertStaff(actor,STORE_WRITE_ROLES);
 const request=bulkProductRailInput.parse(raw);
 const commands=request.phase==="preview"?request.product_ids.map(product_id=>({product_id,payment_rails:request.payment_rails})):request.commands;
 if(new Set(commands.map(c=>c.product_id)).size!==commands.length)throw new Error("Duplicate products in batch.");
 const items=[];
 // Small bounded batches avoid a 50-row sequential Worker timeout.
 for(let offset=0;offset<commands.length;offset+=3){
  const batch=await Promise.all(commands.slice(offset,offset+3).map(async command=>{
   try{
    const result=await manageProductRails(actor,command,"bulk");
    return {product_id:command.product_id,result,error:null};
   }catch(error){
    const detail=error instanceof Error?error.message:"";
    const safe=/^Product is not eligible|^Product or configuration changed|^Product rail confirmation refused|^confirm_token_|^An active paid|^Boost XP|^Settings changed|^Product rail revision unavailable/.test(detail);
    return {product_id:command.product_id,result:null,error:safe?detail:"Product operation unavailable; reconcile before retrying."};
   }
  }));
  items.push(...batch);
 }
 return bulkProductRailResult.parse({phase:request.phase,items});
}
