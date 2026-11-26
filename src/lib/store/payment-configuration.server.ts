import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { supabaseRuntimeDb,resolveHitpayCurrentMode,resolveHitpayRuntime,probeHitpayLiveKey,resolvePaymentRailSettings,railEnabled } from "@/lib/hitpay-runtime.server";
import { normalizeDomainRules } from "@/lib/hitpay-settings.server";
import { HITPAY_GO_LIVE_PHRASE,HITPAY_WEBHOOK_PATH,isHitpayOnlyDomain,PAYMENT_DOMAINS,PAYMENT_RAILS } from "@/lib/hitpay-settings.types";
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
const digest=(value:unknown)=>createHash("sha256").update(canonicalJson(value)).digest("hex");
function fingerprint(change:PaymentChange,rev:string){return digest({change,revision:rev});}
function target(change:PaymentChange){return change.kind==="mode"?"mode:"+change.target:change.kind==="rail"?"rail:"+change.rail:"domain:"+change.domain+":"+change.rail;}
export async function readPaymentConfiguration(actorId:string,probeLive=false){
 await assertAdmin(actorId);
 const rev=await revision();
 const raw=await db.rpc("hitpay_admin_settings_view");
 if(raw.error||!raw.data||typeof raw.data!=="object")throw new Error("Payment configuration unavailable.");
 const row=raw.data as Record<string,unknown>;
 const mode=await resolveHitpayCurrentMode();
 const resolve=async(mode:"sandbox"|"live")=>{
  try{const r=await resolveHitpayRuntime({mode});return {configured:true,source:r.credentialSource} as const;}
  catch{return {configured:false,source:null} as const;}
 };
 const [sandbox,live]=await Promise.all([resolve("sandbox"),resolve("live")]);
 const rails=await resolvePaymentRailSettings();
 const webhook=await supabaseAdmin.from("webhook_events").select("order_id,created_at,signature_valid,http_status,event_type,payment_id,error")
  .eq("provider","hitpay").order("created_at",{ascending:false}).limit(100);
 const webhookRows=webhook.data??[];
 const valid=webhookRows.filter(r=>r.signature_valid===true&&r.http_status!==null&&r.http_status>=200&&r.http_status<300);
 const slots=(row.slots??{}) as Record<string,{set_at?:unknown}>;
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
 let liveProbe:"not_run"|"passed"|"failed"="not_run";
 if(probeLive&&live.configured&&live.source==="vault"){
  try{const rt=await resolveHitpayRuntime({mode:"live"});liveProbe=(await probeHitpayLiveKey(rt.apiKey)).ok?"passed":"failed";}
  catch{liveProbe="failed";}
 }
 if(await revision()!==rev)throw new Error("Payment configuration changed while reading; refresh.");
 const expected=brandedUrl(HITPAY_WEBHOOK_PATH);
 return paymentConfigView.parse({revision:rev,mode:mode.mode,mode_source:mode.modeSource,sandbox,live,
  enabled:{hitpay:row.hitpay_enabled!==false,whatsapp:row.whatsapp_enabled===true,duitnow:row.duitnow_enabled!==false},
  domain_rules:normalizeDomainRules(row.domain_rules),
  ready:{hitpay:rails.hitpayReady,whatsapp:rails.whatsappReady,duitnow:rails.duitnowReady},
  effective_domain_rails:Object.fromEntries(PAYMENT_DOMAINS.map(domain=>[domain,Object.fromEntries(PAYMENT_RAILS.map(rail=>[rail,railEnabled(rails,domain,rail)]))])),
  webhook:{diagnostics_available:diagnosticsAvailable,configured_url_matches:(row.live_webhook_url??expected)===expected,recent_valid:valid.length,
   recent_invalid:webhookRows.filter(r=>r.signature_valid===false).length,live_order_deliveries:liveCount,
   scope:"recent_100_local_deliveries_not_provider_proof"},live_probe:liveProbe});
}
function blockersFor(change:PaymentChange,view:Awaited<ReturnType<typeof readPaymentConfiguration>>){
 const blockers:string[]=[];
 if(change.kind==="mode"&&change.target==="live"){
  if(!view.live.configured||view.live.source!=="vault")blockers.push("Live Vault key and salt required.");
  if(!view.enabled.hitpay)blockers.push("HitPay is disabled.");
  if(!view.domain_rules.store?.hitpay)blockers.push("Store HitPay rail is disabled.");
  if(!view.webhook.diagnostics_available)blockers.push("Webhook diagnostics unavailable.");
  if(!view.webhook.configured_url_matches)blockers.push("Live webhook URL does not match the canonical endpoint.");
  if(view.webhook.live_order_deliveries===0)blockers.push("No recent signed live-order webhook receipt after credential rotation; provider verification required.");
  if(view.live_probe!=="passed")blockers.push("Live connectivity check has not passed.");
 }
 if(change.kind!=="mode"&&change.rail==="hitpay"&&change.enabled&&view.mode==="live")blockers.push("Switch to sandbox before enabling a HitPay rail, then use explicit live activation.");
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
  const view=await readPaymentConfiguration(actorId,live);
  const blockers=blockersFor(input.change,view);
  return paymentConfigResult.parse({state:"preview",revision:view.revision,change:input.change,checks:view,blockers,
   confirm_token:issueConfirmToken({actorId,tool:TOOL,target:target(input.change),fingerprint:fingerprint(input.change,view.revision)})});
 }
 if(!input.revision)throw new Error("Preview revision required.");
 if(live&&input.confirm_phrase!==HITPAY_GO_LIVE_PHRASE)throw new Error("Explicit live real-money confirmation required.");
 const auth=verifyConfirmToken({token:input.confirm_token,actorId,tool:TOOL,target:target(input.change),fingerprint:fingerprint(input.change,input.revision)});
 if(!auth.ok)throw new Error(auth.code);
 let liveCheck:null|typeof HITPAY_GO_LIVE_PHRASE=null;
 // On stale revision the RPC may return only an exact existing receipt, never a new write.
 if(await revision()===input.revision){
  const view=await readPaymentConfiguration(actorId,live);
  if(view.revision!==input.revision)throw new Error("Payment configuration changed; preview again.");
  const blockers=blockersFor(input.change,view);
  if(blockers.length)throw new Error(blockers.join(" "));
  if(live)liveCheck=HITPAY_GO_LIVE_PHRASE;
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
