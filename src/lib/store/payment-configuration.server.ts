import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { supabaseRuntimeDb,resolveHitpayRuntime,probeHitpayLiveKey } from "@/lib/hitpay-runtime.server";
import {readPaymentControlAuthority,readPaymentAuthority,authorityAllows} from "./payment-authority";
import { HITPAY_WEBHOOK_PATH,HITPAY_GO_LIVE_PHRASE,isHitpayOnlyDomain,PAYMENT_DOMAINS,PAYMENT_RAILS } from "@/lib/hitpay-settings.types";
import { brandedUrl } from "@/lib/routes";
import { issueConfirmToken,verifyConfirmToken } from "@/lib/mcp/tools/_confirm-token";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import { configCommand,paymentConfigView,paymentConfigResult,paymentHistoryInput,paymentHistoryResult,paymentChange,revisionSchema,type PaymentChange } from "./payment-configuration";

const TOOL="store_manage_payment_configuration";
const db=supabaseRuntimeDb();
async function revision(){
 const r=await db.rpc("hitpay_config_revision_v1");
 if(r.error)throw new Error("Payment configuration revision unavailable; reload after the required migration.");
 return revisionSchema.parse(r.data);
}
export async function assertPaymentSettingsWriteAuthority(actorId:string){
 await assertAdmin(actorId);
 const rev=await revision();
 await readPaymentControlAuthority(db,rev);
 return rev;
}
const digest=(value:unknown)=>createHash("sha256").update(canonicalJson(value)).digest("hex");
function fingerprint(change:PaymentChange,rev:string){return digest({change,revision:rev});}
function target(change:PaymentChange){return change.kind==="mode"?"mode:"+change.target:change.kind==="rail"?"rail:"+change.rail:"domain:"+change.domain+":"+change.rail;}
export async function readPaymentConfiguration(actorId:string){
 await assertAdmin(actorId);
 const rev=await revision();
 const raw=await db.rpc("hitpay_admin_settings_view");
 if(raw.error||!raw.data||typeof raw.data!=="object")throw new Error("Payment configuration unavailable.");
 const row=raw.data as Record<string,unknown>;
 const authority=await readPaymentControlAuthority(db,rev);
 const runtime=await readPaymentAuthority(db,rev);
 if(runtime.mode!==authority.mode)throw Error("Payment runtime revision changed; refresh.");
 if(row.mode!==authority.mode||PAYMENT_RAILS.some(r=>row[r+"_enabled"]!==authority.enabled[r]))throw Error("Payment configuration changed or is unavailable.");
 // The active-mode authority only describes one environment. Both environments
 // have separate, non-secret Vault metadata. Read each pair independently so
 // switching views never makes the inactive Vault appear to lose its credentials.
 const slots=(row.slots??{}) as Record<string,{set_at?:unknown}>;
 const available=(mode:"sandbox"|"live")=>{
  const stored=Boolean(slots[mode+"_api_key"]?.set_at&&slots[mode+"_salt"]?.set_at);
  return stored?{configured:true,source:"vault" as const}
   :authority.mode===mode?{configured:authority.configured.hitpay,source:authority.source}
   :{configured:false,source:null};
 };
 const sandbox=available("sandbox"),live=available("live");
 const webhook=await supabaseAdmin.from("webhook_events").select("order_id,created_at,signature_valid,http_status,event_type,payment_id,error")
  .eq("provider","hitpay").order("created_at",{ascending:false}).limit(100);
 const webhookRows=webhook.data??[];
 const valid=webhookRows.filter(r=>r.signature_valid===true&&r.http_status!==null&&r.http_status>=200&&r.http_status<300);
 // A live readiness receipt must be newer than the latest live credential rotation.
 const liveKeyAt=Date.parse(String(slots.live_api_key?.set_at??""));
 const liveSaltAt=Date.parse(String(slots.live_salt?.set_at??""));
 const rotation=Math.max(liveKeyAt,liveSaltAt);
 const relevant=valid.filter(r=>r.event_type==="ilwir_live_order_verified_v1"&&!r.error&&r.payment_id&&Number.isFinite(rotation)&&Date.parse(r.created_at)>=rotation&&Date.parse(r.created_at)>=Date.now()-30*86400000&&r.order_id);
 const ids=[...new Set(relevant.map(r=>r.order_id!))];
 const orders=ids.length?await supabaseAdmin.from("orders").select("id,payment_mode").in("id",ids):{data:[],error:null};
 const diagnosticsAvailable=!webhook.error&&!!webhook.data&&!orders.error&&!!orders.data;
 const liveIds=new Set((orders.data??[]).filter(r=>r.payment_mode==="live").map(r=>r.id));
 const liveCount=relevant.filter(r=>liveIds.has(r.order_id!)).length;
 const liveProbe="not_run" as const;
 if(await revision()!==rev)throw new Error("Payment configuration changed while reading; refresh.");
 const expected=brandedUrl(HITPAY_WEBHOOK_PATH);
 const accepting=runtime.acceptingNewPayments===true;
 return paymentConfigView.parse({control_plane_version:"vault-control-v1",accepting_new_payments:accepting,revision:rev,mode:authority.mode,mode_source:"settings",sandbox,live,
  enabled:authority.enabled,configured:authority.configured,accepting_domains:runtime.acceptingDomains,domain_rules:authority.domainRules,ready:accepting?runtime.ready:{hitpay:false,whatsapp:false,duitnow:false},
  effective_domain_rails:Object.fromEntries(PAYMENT_DOMAINS.map(domain=>[domain,Object.fromEntries(PAYMENT_RAILS.map(rail=>[rail,accepting&&authorityAllows(runtime,domain,rail)]))])),
  webhook:{diagnostics_available:diagnosticsAvailable,configured_url_matches:row.live_webhook_url===expected,recent_valid:valid.length,
   recent_invalid:webhookRows.filter(r=>r.signature_valid===false).length,live_order_deliveries:liveCount,
   scope:"recent_100_local_deliveries_not_provider_proof"},live_probe:liveProbe});
}
function blockersFor(change:PaymentChange,view:Awaited<ReturnType<typeof readPaymentConfiguration>>){
 const blockers:string[]=[];
 if(change.kind==="mode"&&change.target==="live"&&(!view.live.configured||view.live.source!=="vault"))blockers.push("Save the Live HitPay API key and salt first.");
 if(change.kind==="domain"&&isHitpayOnlyDomain(change.domain)&&((change.rail==="hitpay")!==change.enabled))
  blockers.push("Membership and Boost XP rails are permanently HitPay-only.");
 return blockers;
}
export async function managePaymentConfiguration(actorId:string,raw:unknown){
 await assertAdmin(actorId);
 const input=configCommand.parse(raw);
 const live=input.change.kind==="mode"&&input.change.target==="live";
 if(!input.confirm_token){
  if(input.revision||input.confirm_phrase)throw new Error("Preview must not include confirmation fields.");
  const view=await readPaymentConfiguration(actorId);
  const blockers=blockersFor(input.change,view);
  return paymentConfigResult.parse({state:"preview",revision:view.revision,change:input.change,checks:view,blockers,
   confirm_token:issueConfirmToken({actorId,tool:TOOL,target:target(input.change),fingerprint:fingerprint(input.change,view.revision)})});
 }
 if(!input.revision)throw new Error("Preview revision required.");
 if(live&&input.confirm_phrase!==HITPAY_GO_LIVE_PHRASE)throw Error("Explicit Live mode confirmation required.");
 const auth=verifyConfirmToken({token:input.confirm_token,actorId,tool:TOOL,target:target(input.change),fingerprint:fingerprint(input.change,input.revision)});
 if(!auth.ok)throw new Error(auth.code);
 await readPaymentControlAuthority(db);
 let liveCheck:string|null=null;
 // On stale revision the RPC may return only an exact existing receipt, never a new write.
 if(await revision()===input.revision){
  const view=await readPaymentConfiguration(actorId);
  if(view.revision!==input.revision)throw new Error("Payment configuration changed; preview again.");
  const blockers=blockersFor(input.change,view);
  if(blockers.length)throw new Error(blockers.join(" "));
  if(live){
   // Read only, using the actual mode-specific Vault pair. Never expose a key or
   // use sandbox/shared environment credentials as live evidence.
   const runtime=await resolveHitpayRuntime({mode:"live",db});
   if(runtime.credentialSource!=="vault")throw Error("Live credentials must be stored in Vault.");
   const probe=await probeHitpayLiveKey(runtime.apiKey);
   if(!probe.ok)throw Error(probe.reason);
   if(await revision()!==input.revision)throw Error("Payment configuration changed; preview again.");
   liveCheck="ok";
  }
 }
 const result=await db.rpc("hitpay_confirm_config_v1",{p_actor:actorId,p_revision:input.revision,
  p_operation_key:digest({actorId,nonce:auth.nonce}),p_change:input.change,p_live_check:liveCheck});
 if(result.error)throw new Error(result.error.message.includes("PAYMENT_CONFIG_STALE")?"Payment configuration changed; preview again.":"Payment configuration confirmation refused; reload and reconcile.");
 const receipt=result.data as {receipt_id?:unknown;revision?:unknown;replayed?:unknown}|null;
 let readBack:"verified"|"superseded"|"unavailable"="unavailable";
 try{
  const view=await readPaymentConfiguration(actorId);
  const change=input.change;
  const matches=change.kind==="mode"?view.mode===change.target:
    change.kind==="rail"?view.enabled[change.rail]===change.enabled:view.domain_rules[change.domain]?.[change.rail]===change.enabled;
  readBack=view.revision===receipt?.revision&&matches?"verified":"superseded";
 }catch{console.warn("Payment configuration receipt committed; read-back unavailable.");}
 return paymentConfigResult.parse({state:"confirmed",...receipt,read_back:readBack});
}
export async function readPaymentConfigurationHistory(actorId:string,raw:unknown){
 await assertAdmin(actorId);
 const {limit}=paymentHistoryInput.parse(raw);
 const r=await supabaseAdmin.from("admin_audit_log").select("id,created_at,action,metadata")
  .eq("resource_type","hitpay_settings").order("created_at",{ascending:false}).order("id",{ascending:false}).limit(limit+1);
 if(r.error||!r.data)throw new Error("Payment settings history unavailable.");
 return paymentHistoryResult.parse({truncated:r.data.length>limit,items:r.data.slice(0,limit).map(row=>{
  const meta=(row.metadata??{}) as Record<string,unknown>;
  const change=paymentChange.safeParse(meta.change);
  const restore=paymentChange.safeParse(meta.previous_change);
  return {id:row.id,at:row.created_at,action:row.action,
   change:row.action==="hitpay.config_confirmed_v1"&&change.success?change.data:null,
   restore_change:row.action==="hitpay.config_confirmed_v1"&&restore.success?restore.data:null,
   before_revision:revisionSchema.safeParse(meta.before_revision).success?meta.before_revision:null,
   after_revision:revisionSchema.safeParse(meta.after_revision).success?meta.after_revision:null};
 })});
}
