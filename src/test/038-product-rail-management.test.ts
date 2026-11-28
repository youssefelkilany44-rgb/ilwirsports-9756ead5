// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
import {DEFAULT_PAYMENT_DOMAIN_RULES} from "@/lib/hitpay-settings.types";
import {merchantStockState} from "@/lib/store/merchant-product-index";
const h=vi.hoisted(()=>({rpc:vi.fn(),staff:vi.fn(),getProduct:vi.fn(),settings:vi.fn(),accepting:false}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:h.staff,STORE_WRITE_ROLES:["admin","store_manager"]}));
vi.mock("@/lib/hitpay-runtime.server",()=>({supabaseRuntimeDb:()=>({rpc:h.rpc}),resolvePaymentRailSettings:h.settings}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:()=>({select:(columns:string)=>({eq:(_col:string,id:string)=>({maybeSingle:()=>h.getProduct(id,columns)})})})}}));
import {manageProductRails,manageBulkProductRails,readPublicationState} from "@/lib/store/product-rail-management.server";
import {saveProductPaymentRails} from "@/lib/store/product-payment-rails.server";
import type {ProductRailResult} from "@/lib/store/product-rail-policy";
const product="11111111-1111-4111-8111-111111111111",draft="22222222-2222-4222-8222-222222222222",actor="33333333-3333-4333-8333-333333333333",other="44444444-4444-4444-8444-444444444444";
const rails={hitpay:true,whatsapp:false,duitnow:false},all={hitpay:true,whatsapp:true,duitnow:true},off={hitpay:false,whatsapp:false,duitnow:false};
const rev="a".repeat(32),cfg="b".repeat(32),next="c".repeat(32);
const snapshots=new Map<string,any>(),receipts=new Map<string,any>();
function exact(p:ProductRailResult){
 if(p.state!=="preview")throw new Error("expected preview");
 return {product_id:p.current.product_id,payment_rails:p.proposed.saved,revision:p.current.revision,configuration_revision:p.current.configuration_revision,confirm_token:p.confirm_token};
}
beforeEach(()=>{
 vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","local-fixture-not-a-real-key");
 snapshots.clear();receipts.clear();h.accepting=false;
 for(const id of [product,draft])snapshots.set(id,{product_id:id,revision:rev,configuration_revision:cfg,active:id===product,paid:true,boost:false,saved:all});
 h.staff.mockReset().mockResolvedValue(["admin"]);
 h.settings.mockReset().mockResolvedValue({hitpayEnabled:true,whatsappEnabled:false,duitnowEnabled:true,hitpayConfigured:true,whatsappConfigured:true,duitnowConfigured:true,domainRules:DEFAULT_PAYMENT_DOMAIN_RULES});
 h.getProduct.mockReset().mockImplementation(async(id:string,columns:string)=>{
   if(columns.split(",").some(c=>!["id","title","slug","status","is_active","catalog_visible","archived_at","draft_of"].includes(c)))return {data:null,error:{message:"column does not exist"}};
   return {data:{id,title:id===product?"Match jersey":"Draft",slug:id===product?"match-jersey":"draft",status:id===product?"published":"draft",is_active:id===product,catalog_visible:true,draft_of:null},error:null};
 });
 h.rpc.mockReset().mockImplementation(async(name:string,args:any)=>{
   if(name==="admin_payment_readiness_v2"||name==="admin_payment_configuration_authority_v2"){
    const revision=snapshots.get(product).configuration_revision,enabled={hitpay:true,whatsapp:false,duitnow:true};
    return {data:{...(name==="admin_payment_configuration_authority_v2"?{control_plane_version:"vault-control-v1",accepting_new_payments:false}:{accepting_new_payments:h.accepting,accepting_domains:h.accepting?["store"]:[]}),authority_version:"payment-authority-v2",revision,mode:"sandbox",enabled,configured:all,ready:enabled,domain_rules:DEFAULT_PAYMENT_DOMAIN_RULES,hitpay_evidence:{source:"vault",mode:"sandbox",revision}},error:null};
   }
   const s=snapshots.get(args.p_product_id);
   if(name==="admin_product_publication_snapshot_v1")return {data:{...structuredClone(s),publication_revision:s.publication_revision??rev,media_slots_valid:s.media_slots_valid??true,product:{id:s.product_id,title:"Product",billing_model:"one_time",price_cents:1000,status:"draft"}},error:null};
   if(name==="admin_product_rail_snapshot_v1")return {data:structuredClone(s),error:null};
   if(name!=="admin_confirm_product_payment_rails_v1")throw new Error("unexpected RPC");
   const prior=receipts.get(args.p_key);
   if(prior)return {data:{...prior,replayed:true},error:null};
   if(s.revision!==args.p_revision||s.configuration_revision!==args.p_configuration_revision)return {data:null,error:{message:"stale_preview"}};
   Object.assign(s,{saved:args.p_rails,revision:next});
   const receipt={audit_id:product,revision:next,replayed:false};receipts.set(args.p_key,receipt);return {data:receipt,error:null};
 });
});
afterEach(()=>vi.unstubAllEnvs());
const mutations=()=>h.rpc.mock.calls.filter(([name])=>name==="admin_confirm_product_payment_rails_v1");
describe("revision-bound product rail management",()=>{
 it("does not mutate at preview and commits the exact request once with a replay receipt",async()=>{
  const p=await manageProductRails(actor,{product_id:product,payment_rails:rails});
  expect(mutations()).toHaveLength(0);
  if(p.state!=="preview")throw Error("expected preview");
  expect(p.proposed.rails.find(r=>r.rail==="hitpay")).toMatchObject({saved:true,configuration_effective:true,effective:false,reason:"acceptance_paused"});
  expect(p.proposed.rails.every(r=>!r.effective)).toBe(true);
  expect(p.blockers).toEqual([]);
  const c=exact(p);
  expect(await manageProductRails(actor,c)).toMatchObject({state:"confirmed",replayed:false,read_back:"verified"});
  expect(await manageProductRails(actor,c)).toMatchObject({state:"confirmed",replayed:true});
  expect(receipts.size).toBe(1);
  expect(mutations()[0][1]).toMatchObject({p_actor:actor,p_revision:rev,p_configuration_revision:cfg,p_rails:rails,p_effective:rails});
 });
 it.each(["admin","super_admin","store_manager"])("checks the actual role authority for %s before confirming",async(role)=>{
  h.staff.mockResolvedValue([role]);
  const p=await manageProductRails(actor,{product_id:product,payment_rails:rails});
  const c=exact(p);
  expect(await manageProductRails(actor,c)).toMatchObject({state:"confirmed",replayed:false});
  expect(h.staff).toHaveBeenCalledWith(actor,["admin","store_manager"]);
  expect(mutations()).toHaveLength(1);
 });
 it.each([["audit_missing","product_rails_update_failed"],["product_needs_a_rail","product_needs_a_rail"]])("does not report confirmation for refused RPC %s",async(message,code)=>{
  const c=exact(await manageProductRails(actor,{product_id:product,payment_rails:rails}));
  const impl=h.rpc.getMockImplementation()!;
  h.rpc.mockImplementation(async(name,args)=>name==="admin_confirm_product_payment_rails_v1"?{data:null,error:{message}}:impl(name,args));
  await expect(manageProductRails(actor,c)).rejects.toMatchObject({code});
  expect(receipts.size).toBe(0);
  expect(snapshots.get(product).saved).toEqual(all);
 });
 it("bulk reports individual audit failures without claiming a successful mutation",async()=>{
  const p=await manageBulkProductRails(actor,{phase:"preview",product_ids:[product],payment_rails:rails});
  const c=exact(p.items[0].result!);
  const impl=h.rpc.getMockImplementation()!;
  h.rpc.mockImplementation(async(name,args)=>name==="admin_confirm_product_payment_rails_v1"?{data:null,error:{message:"audit_missing"}}:impl(name,args));
  const result=await manageBulkProductRails(actor,{phase:"confirm",commands:[c]});
  expect(result.items[0].result).toBeNull();
  expect(result.items[0].error).toMatch(/confirmation refused/i);
  expect(receipts.size).toBe(0);
  expect(snapshots.get(product).saved).toEqual(all);
 });
 it("shows the real released Store methods rather than a hard-coded approval hold",async()=>{
  h.accepting=true;
  const p=await manageProductRails(actor,{product_id:product,payment_rails:all});
  if(p.state!=="preview")throw Error("expected preview");
  expect(p.current.rails.find(r=>r.rail==="hitpay")).toMatchObject({effective:true,configuration_effective:true,reason:"available"});
  expect(p.current.rails.find(r=>r.rail==="duitnow")).toMatchObject({effective:true,reason:"available"});
  expect(p.current.rails.find(r=>r.rail==="whatsapp")).toMatchObject({effective:false,reason:"global_disabled"});
 });
 it("rejects changed payload and cross-actor token before the mutation RPC",async()=>{
  const c=exact(await manageProductRails(actor,{product_id:product,payment_rails:rails}));
  await expect(manageProductRails(other,c)).rejects.toMatchObject({code:"confirm_token_invalid"});
  await expect(manageProductRails(actor,{...c,payment_rails:all})).rejects.toMatchObject({code:"confirm_token_stale"});
  expect(mutations()).toHaveLength(0);
 });
 it("fails closed on global drift and no effective rails",async()=>{
  const c=exact(await manageProductRails(actor,{product_id:product,payment_rails:rails}));
  snapshots.get(product).configuration_revision=next;
  await expect(manageProductRails(actor,c)).rejects.toMatchObject({code:"stale_preview"});
  expect(receipts.size).toBe(0);
  const emergency=exact(await manageProductRails(actor,{product_id:product,payment_rails:off}));
  await expect(manageProductRails(actor,emergency)).resolves.toMatchObject({state:"confirmed",replayed:false});
  await expect(manageProductRails(actor,emergency)).resolves.toMatchObject({state:"confirmed",replayed:true});
  const blocked=exact(await manageProductRails(actor,{product_id:product,payment_rails:{...off,whatsapp:true}}));
  await expect(manageProductRails(actor,blocked)).rejects.toThrow(/usable payment rail/);
  expect(receipts.size).toBe(1);
 });
 it("refuses unauthorized actor before any snapshot",async()=>{
  h.staff.mockRejectedValueOnce(new Error("Staff access required"));
  await expect(manageProductRails(other,{product_id:product,payment_rails:rails})).rejects.toThrow(/Staff/);
  expect(h.rpc).not.toHaveBeenCalled();
 });
 it("bulk excludes drafts and binds tokens to bulk scope",async()=>{
  const p=await manageBulkProductRails(actor,{phase:"preview",product_ids:[product,draft],payment_rails:rails});
  expect(p.items[1].error).toMatch(/not eligible/);
  const c=exact(p.items[0].result!);
  await expect(manageProductRails(actor,c)).rejects.toMatchObject({code:"confirm_token_invalid"});
  const r=await manageBulkProductRails(actor,{phase:"confirm",commands:[c]});
  expect(r.items[0].result).toMatchObject({state:"confirmed",read_back:"verified"});
  await expect(manageBulkProductRails(actor,{phase:"preview",product_ids:[product,product],payment_rails:rails})).rejects.toThrow(/Duplicate/);
 });
 it("bulk reads real catalog columns and denies QA or shadow drafts before a signed preview",async()=>{
  for(const identity of [{slug:"qa-test",draft_of:null},{slug:"regular",draft_of:draft}]){
   h.getProduct.mockResolvedValueOnce({data:{id:product,status:"published",is_active:true,catalog_visible:true,...identity},error:null});
   const p=await manageBulkProductRails(actor,{phase:"preview",product_ids:[product],payment_rails:rails});
   expect(p.items[0].result).toBeNull();expect(p.items[0].error).toMatch(/not eligible/);
  }
  expect(h.getProduct.mock.calls[0][1]).toBe("id,title,slug,status,is_active,catalog_visible,archived_at,draft_of");
  expect(mutations()).toHaveLength(0);
 });
 it("creation bridge refuses active existing products and verifies draft receipt",async()=>{
  await expect(saveProductPaymentRails(null,actor,product,rails)).rejects.toThrow(/Draft rail initialization refused/);
  await expect(saveProductPaymentRails(null,actor,draft,off)).rejects.toThrow(/effective payment method/);
  await expect(saveProductPaymentRails(null,actor,draft,rails)).resolves.toBeUndefined();
  expect(mutations()).toHaveLength(1);
 });
});
describe("honest inventory status",()=>{
 const p={product_kind:"physical",product_variants:[{stock:8,reserved:8}]};
 it("uses reserved subtraction for sold out and low availability",()=>{
  expect(merchantStockState(p)).toBe("out_of_stock");
  expect(merchantStockState(p,{stock:12,reserved:8})).toBe("low_stock");
  expect(merchantStockState(p,{stock:20,reserved:0})).toBe("available");
 });
 it("never treats missing or contradictory counts as zero",()=>{
  expect(merchantStockState(p,{stock:0})).toBe("unknown");
  expect(merchantStockState(p,{stock:3,reserved:4})).toBe("unknown");
 });
 it("distinguishes preorder and non-stock-gated products",()=>{
  expect(merchantStockState({...p,preorder:true})).toBe("preorder");
  expect(merchantStockState({product_kind:"digital_download"})).toBe("not_stock_gated");
 });
});

 describe("publication readiness authority",()=>{
 it("uses current v2 payment readiness and blocks invalid media",async()=>{
  const result=await readPublicationState(product);
  expect(result.proof.effective.hitpay).toBe(true);
  expect(h.rpc.mock.calls.map(([name])=>name)).toContain("admin_payment_readiness_v2");
  expect(h.settings).not.toHaveBeenCalled();
  snapshots.get(product).media_slots_valid=false;
  expect((await readPublicationState(product)).proof.blockers).toContain("media_slot_unavailable");
 });
});
