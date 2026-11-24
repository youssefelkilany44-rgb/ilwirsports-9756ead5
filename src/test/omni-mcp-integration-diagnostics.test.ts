import {beforeEach,describe,it,expect,vi} from "vitest";
import {z} from "zod";
import * as staff from "@/lib/mcp/tools/_staff";
import * as feeds from "@/lib/store-feed.server";
import * as payments from "@/lib/hitpay-runtime.server";
import {DEFAULT_PAYMENT_DOMAIN_RULES} from "@/lib/hitpay-settings.types";
import list from "@/lib/mcp/tools/store-list-integrations";
import get from "@/lib/mcp/tools/store-get-integration-status";
import validate from "@/lib/mcp/tools/store-validate-integration";
const ctx={isAuthenticated:()=>true,getUserId:()=>"actor"} as any;
const fixture:feeds.FeedItem={id:"item",itemGroupId:"product",title:"Fixture",description:"A real fixture",link:"https://ilwirsports.app/product/fixture",imageLink:"https://ilwirsports.app/media/fixture.png",additionalImages:[],availability:"in_stock",price:"19.00 MYR",condition:"new",brand:"ILWIR Sports"};
const settings={hitpayEnabled:true,whatsappEnabled:true,duitnowEnabled:false,hitpayReady:true,whatsappReady:true,duitnowReady:false,hitpayConfigured:true,whatsappConfigured:true,duitnowConfigured:false,domainRules:DEFAULT_PAYMENT_DOMAIN_RULES};
const role=(role:string)=>vi.spyOn(staff,"requireStaff").mockResolvedValue({ok:true,userId:"actor",role});
const check=(tool:any,r:any)=>expect(z.object(tool.outputSchema).strict().safeParse(r.structuredContent).success).toBe(true);
beforeEach(()=>{
 vi.restoreAllMocks();
 role("admin");
 vi.spyOn(feeds,"loadFeedItems").mockResolvedValue({items:[fixture],skipped:[],error:false});
 vi.spyOn(payments,"resolvePaymentRailSettings").mockResolvedValue(settings);
 vi.spyOn(payments,"resolveHitpayCurrentMode").mockResolvedValue({mode:"sandbox",modeSource:"settings"});
 vi.spyOn(payments,"resolveHitpayRuntime").mockResolvedValue({mode:"sandbox",modeSource:"record",credentialSource:"vault",apiBase:"https://api.sandbox.hit-pay.com",apiKey:"PRIVATE_KEY",salt:"PRIVATE_SALT",salts:["PRIVATE_SALT"]});
});
describe("canonical integration diagnostics",()=>{
 it("lists actual source results only for eligible integrations; no payment secrets",async()=>{
  const r=await list.handler({},ctx) as any;check(list,r);
  expect(r.structuredContent.integrations).toHaveLength(6);
  expect(r.structuredContent.integrations.find((x:any)=>x.id==="hitpay")).toMatchObject({mode:"sandbox",credential_source:"vault",ready:true,provider_verified:false});
  expect(r.structuredContent.integrations.find((x:any)=>x.id==="whatsapp").effective_domains).not.toContain("memberships");
  expect(r.structuredContent.integrations.find((x:any)=>x.id==="duitnow")).toMatchObject({state:"disabled",effective_domains:[]});
  expect(JSON.stringify(r)).not.toContain("PRIVATE_");
  expect(feeds.loadFeedItems).toHaveBeenCalledTimes(1);expect(payments.resolvePaymentRailSettings).toHaveBeenCalledTimes(1);
 });
 it("manager sees only feeds and cannot read payment configuration",async()=>{
  role("store_manager");const r=await list.handler({},ctx) as any;check(list,r);
  expect(r.structuredContent.integrations.map((x:any)=>x.id)).toEqual(["google_feed","meta_feed","tiktok_feed"]);
  for(const tool of [get,validate])expect((await tool.handler({id:"hitpay"},ctx) as any).structuredContent.error.code).toBe("not_found");
  expect(payments.resolvePaymentRailSettings).not.toHaveBeenCalled();
 });
 it("refuses unauthenticated and unauthorized callers before accessing source",async()=>{
  expect((await list.handler({}, {...ctx,getUserId:()=>null}) as any).structuredContent.error.code).toBe("unauthenticated");
  vi.spyOn(staff,"requireStaff").mockResolvedValue({ok:false,code:"forbidden",error:"Denied"});
  expect((await get.handler({id:"google_feed"},ctx) as any).structuredContent.error.code).toBe("forbidden");
  expect(feeds.loadFeedItems).not.toHaveBeenCalled();
 });
 it("executes actual canonical serializers; counts bytes without exposing catalog payload",async()=>{
  for(const [id,serialize] of [["google_feed",feeds.toGoogleXml],["meta_feed",feeds.toMetaCsv],["tiktok_feed",feeds.toTikTokCsv]] as const){
   const r=await validate.handler({id},ctx) as any;check(validate,r);
   expect(r.structuredContent.integration).toMatchObject({state:"configured",included:1,validation:"local_serialization",serialized_bytes:new TextEncoder().encode(serialize([fixture])).length,provider_verified:false,counts_complete:false});
   expect(JSON.stringify(r)).not.toContain(fixture.imageLink);
  }
 });
 it("does not turn a backend failure or empty feed into readiness",async()=>{
  vi.mocked(feeds.loadFeedItems).mockResolvedValueOnce({items:[],skipped:[],error:true,errorMessage:"PRIVATE_DB"}).mockResolvedValueOnce({items:[],skipped:[],error:false});
  const r=await get.handler({id:"google_feed"},ctx) as any;check(get,r);
  expect(r.structuredContent.integration).toMatchObject({state:"unavailable",included:null});expect(JSON.stringify(r)).not.toContain("PRIVATE_DB");
  expect((await validate.handler({id:"google_feed"},ctx) as any).structuredContent.integration.state).toBe("empty");
 });
 it("fails closed if effective HitPay runtime cannot resolve credentials",async()=>{
  vi.mocked(payments.resolveHitpayRuntime).mockRejectedValue(new Error("PRIVATE_VAULT"));
  const r=await validate.handler({id:"hitpay"},ctx) as any;check(validate,r);
  expect(r.structuredContent.integration).toMatchObject({state:"not_ready",ready:false,provider_verified:false,credential_source:null,effective_domains:[]});
  expect(JSON.stringify(r)).not.toContain("PRIVATE_VAULT");
 });
 it("retains the known disabled switch if mode lookup fails",async()=>{
  vi.mocked(payments.resolvePaymentRailSettings).mockResolvedValue({...settings,hitpayEnabled:false,hitpayReady:false});
  vi.mocked(payments.resolveHitpayCurrentMode).mockRejectedValue(new Error("PRIVATE"));
  const r=await get.handler({id:"hitpay"},ctx) as any;check(get,r);
  expect(r.structuredContent.integration).toMatchObject({state:"disabled",enabled:false,ready:false,mode:null});
  expect(payments.resolveHitpayRuntime).not.toHaveBeenCalled();
 });
 it("reports null feed items as invalid, not a serialization success",async()=>{
  vi.mocked(feeds.loadFeedItems).mockResolvedValue({items:[null as any],skipped:[],error:false});
  const r=await validate.handler({id:"google_feed"},ctx) as any;check(validate,r);
  expect(r.structuredContent.integration).toMatchObject({state:"not_ready",validation:"local_validation",serialized_bytes:null,validation_issues:["invalid_item"]});
 });
 it("rejects prices overflowing numeric range",async()=>{
  vi.mocked(feeds.loadFeedItems).mockResolvedValue({items:[{...fixture,price:"9".repeat(309)+".00 MYR"}],skipped:[],error:false});
  const r=await validate.handler({id:"google_feed"},ctx) as any;check(validate,r);
  expect(r.structuredContent.integration).toMatchObject({state:"not_ready",validation:"local_validation",serialized_bytes:null,validation_issues:["invalid_item"]});
 });
 it("does not validate duplicate or non-positive feed items",async()=>{
  vi.mocked(feeds.loadFeedItems).mockResolvedValue({items:[fixture,{...fixture,price:"0.00 MYR"}],skipped:[],error:false});
  const r=await validate.handler({id:"google_feed"},ctx) as any;check(validate,r);
  expect(r.structuredContent.integration).toMatchObject({state:"not_ready",validation:"local_validation",serialized_bytes:null,validation_issues:["duplicate_item_id","invalid_item"]});
 });
});