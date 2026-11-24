import {z} from "zod";
import {loadFeedItems,toGoogleXml,toMetaCsv,toTikTokCsv} from "@/lib/store-feed.server";
import {resolveHitpayCurrentMode,resolveHitpayRuntime,resolvePaymentRailSettings,railEnabled} from "@/lib/hitpay-runtime.server";
import {PAYMENT_DOMAINS} from "@/lib/hitpay-settings.types";
export const integrationId=z.enum(["google_feed","meta_feed","tiktok_feed","hitpay","whatsapp","duitnow"]);
type IntegrationId=z.infer<typeof integrationId>;
const feedIds=["google_feed","meta_feed","tiktok_feed"] as const;
const paymentIds=["hitpay","whatsapp","duitnow"] as const;
export const isAdmin=(role:string)=>role==="admin"||role==="super_admin";
export const visibleIntegrations=(role:string):IntegrationId[]=>isAdmin(role)?[...feedIds,...paymentIds]:role==="store_manager"?[...feedIds]:[];
export function integrationReadContext(){
 let feed:ReturnType<typeof loadFeedItems>|undefined, rails:ReturnType<typeof resolvePaymentRailSettings>|undefined;
 return {feed:()=>feed??=loadFeedItems(),rails:()=>rails??=resolvePaymentRailSettings()};
}
const feedUrls={google_feed:"https://ilwirsports.app/api/public/store-feed/google.xml",meta_feed:"https://ilwirsports.app/api/public/store-feed/meta.csv",tiktok_feed:"https://ilwirsports.app/api/public/store-feed/tiktok.csv"};
const count=z.number().int().nonnegative();
export const integrationStatus=z.object({
 id:integrationId,kind:z.enum(["catalog_feed","payment_rail"]),
 state:z.enum(["configured","disabled","not_ready","empty","unavailable"]),
 checked_at:z.string().datetime(),authority:z.enum(["public_catalog_feed","payment_runtime"]),
 endpoint:z.string().url().nullable(),included:count.nullable(),skipped:count.nullable(),
 counts_complete:z.literal(false),mode:z.enum(["sandbox","live"]).nullable(),
 credential_source:z.enum(["vault","env"]).nullable(),
 enabled:z.boolean().nullable(),ready:z.boolean().nullable(),effective_domains:z.array(z.string()),
 validation:z.enum(["source_read","local_validation","local_serialization","configuration_read","unavailable"]),
 serialized_bytes:count.nullable(),validation_issues:z.array(z.enum(["duplicate_item_id","invalid_item"])),provider_verified:z.literal(false),note:z.string(),
}).strict();
type Status=z.infer<typeof integrationStatus>;
const base=(id:IntegrationId):Status=>({
 id,kind:feedIds.includes(id as typeof feedIds[number])?"catalog_feed":"payment_rail",
 state:"unavailable",checked_at:new Date().toISOString(),authority:feedIds.includes(id as typeof feedIds[number])?"public_catalog_feed":"payment_runtime",
 endpoint:null,included:null,skipped:null,counts_complete:false,mode:null,credential_source:null,enabled:null,ready:null,effective_domains:[],
 validation:"unavailable",serialized_bytes:null,validation_issues:[],provider_verified:false,note:"Authoritative source unavailable; no readiness established.",
});
const publicUrl=z.string().url().refine(value=>{try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}});
const feedItem=z.object({id:z.string().min(1),itemGroupId:z.string().min(1),title:z.string().min(1),description:z.string().min(1),link:publicUrl,imageLink:publicUrl,price:z.string().regex(/^\d+\.\d{2} [A-Z]{3}$/).refine(value=>{const amount=Number(value.split(" ")[0]);return Number.isFinite(amount)&&amount>0;}),availability:z.enum(["in_stock","out_of_stock","preorder"]),condition:z.literal("new"),brand:z.string().min(1)});
export async function inspectIntegration(id:IntegrationId,validate:boolean,reads=integrationReadContext()):Promise<Status>{
 const result=base(id);
 try{
  if(id==="google_feed"||id==="meta_feed"||id==="tiktok_feed"){
   const feed=await reads.feed();
   if(feed.error||!Array.isArray(feed.items)||!Array.isArray(feed.skipped))return result;
   const issues:Status["validation_issues"]=[];
   if(validate){
    const ids=feed.items.flatMap(item=>item&&typeof item.id==="string"?[item.id]:[]);
    if(new Set(ids).size!==ids.length)issues.push("duplicate_item_id");
    if(feed.items.some(item=>!feedItem.safeParse(item).success))issues.push("invalid_item");
   }
   const bytes=validate&&!issues.length?new TextEncoder().encode(({google_feed:toGoogleXml,meta_feed:toMetaCsv,tiktok_feed:toTikTokCsv}[id])(feed.items)).length:null;
   return integrationStatus.parse({...result,endpoint:feedUrls[id],state:issues.length?"not_ready":feed.items.length?"configured":"empty",
    included:feed.items.length,skipped:feed.skipped.length,validation:validate?(issues.length?"local_validation":"local_serialization"):"source_read",serialized_bytes:bytes,validation_issues:issues,
    note:"Canonical feed snapshot, bounded source counts. Serialization does not prove public delivery or provider acceptance."});
  }
  const settings=await reads.rails();
  const enabled=id==="hitpay"?settings.hitpayEnabled:id==="whatsapp"?settings.whatsappEnabled:settings.duitnowEnabled;
  let ready=id==="hitpay"?settings.hitpayReady:id==="whatsapp"?settings.whatsappReady:settings.duitnowReady;
  let mode:Status["mode"]=null,source:Status["credential_source"]=null;
  if(id==="hitpay"){
   try{const current=await resolveHitpayCurrentMode();mode=current.mode;}
   catch{return integrationStatus.parse({...result,enabled,ready:enabled?null:false,state:enabled?"unavailable":"disabled",validation:"configuration_read",note:"Global enable switch was read; effective payment mode could not be verified."});}
   if(enabled&&ready){
    try{const runtime=await resolveHitpayRuntime({mode});source=runtime.credentialSource;}
    catch{ready=false;}
   }
  }
  ready=enabled&&ready;
  return integrationStatus.parse({...result,enabled,ready,mode,credential_source:source,
   state:!enabled?"disabled":ready?"configured":"not_ready",
   effective_domains:enabled&&ready?PAYMENT_DOMAINS.filter(domain=>railEnabled(settings,domain,id)):[],
   validation:"configuration_read",note:"Configuration readiness only. No external payment, message, QR transfer, provider acceptance or webhook delivery tested."});
 }catch{return result;}
}
