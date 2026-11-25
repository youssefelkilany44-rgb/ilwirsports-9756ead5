// @vitest-environment node
import {beforeEach,afterEach,describe,it,expect,vi} from "vitest";
import {DEFAULT_PAYMENT_DOMAIN_RULES} from "@/lib/hitpay-settings.types";
import {merchantStockState} from "@/lib/store/merchant-product-index";
const h=vi.hoisted(()=>({rpc:vi.fn(),staff:vi.fn(),getProduct:vi.fn(),settings:vi.fn()}));
vi.mock("@/lib/staff-guard.server",()=>({assertStaff:h.staff,STORE_WRITE_ROLES:["admin","store_manager"]}));
vi.mock("@/lib/hitpay-runtime.server",()=>({supabaseRuntimeDb:()=>({rpc:h.rpc}),resolvePaymentRailSettings:h.settings}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:()=>({select:(columns:string)=>({eq:(_col:string,id:string)=>({maybeSingle:()=>h.getProduct(id,columns)})})})}}));
import {manageProductRails,manageBulkProductRails,readPublicationRailProof,readPublicationState} from "@/lib/store/product-rail-management.server";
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
 snapshots.clear();receipts.clear();
 for(const id of [product,draft])snapshots.set(id,{
  product_id:id,revision:rev,configuration_revision:cfg,publication_revision:"d".repeat(32),
  active:id===product,paid:true,boost:false,saved:all,
  product:{id,title:id===product?"Match jersey":"Draft jersey",slug:id===product?"match-jersey":"draft-jersey",
   description:"A verified match jersey with its actual catalog details.",product_kind:"physical",billing_model:"one_time",
   price_cents:12900,inventory_policy:"finite",status:id===product?"published":"draft",is_active:id===product,
   catalog_visible:id===product,archived_at:null,draft_of:null,
   product_variants:[{id:"variant-a",size:"M",color:"Black",stock:5,price_cents:12900}],
   product_packages:[],product_images:[{id:"image-a",url:"https://cdn.example.test/jersey.webp",alt:"Match jersey"}],
   product_digital_assets:[]},
 });
 h.staff.mockReset().mockResolvedValue(["admin"]);
 h.settings.mockReset().mockResolvedValue({hitpayEnabled:true,whatsappEnabled:false,duitnowEnabled:true,hitpayConfigured:true,whatsappConfigured:true,duitnowConfigured:true,domainRules:DEFAULT_PAYMENT_DOMAIN_RULES});
 h.getProduct.mockReset().mockImplementation(async(id:string,columns:string)=>{
   if(columns.split(",").some(c=>!["id","title","slug","status","is_active","catalog_visible","archived_at","draft_of"].includes(c)))return {data:null,error:{message:"column does not exist"}};
   return {data:{id,title:id===product?"Match jersey":"Draft",slug:id===product?"match-jersey":"draft",status:id===product?"published":"draft",is_active:id===product,catalog_visible:true,draft_of:null},error:null};
 });
 h.rpc.mockReset().mockImplementation(async(name:string,args:any)=>{
   const s=snapshots.get(args.p_product_id);
   if(name==="admin_product_rail_snapshot_v1")return {data:structuredClone(s),error:null};
   if(name==="admin_product_publication_snapshot_v1")return {data:structuredClone(s),error:null};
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
  const c=exact(p);
  expect(await manageProductRails(actor,c)).toMatchObject({state:"confirmed",replayed:false,read_back:"verified"});
  expect(await manageProductRails(actor,c)).toMatchObject({state:"confirmed",replayed:true});
  expect(receipts.size).toBe(1);
  expect(mutations()[0][1]).toMatchObject({p_actor:actor,p_revision:rev,p_configuration_revision:cfg,p_rails:rails,p_effective:rails});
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
  const blocked=exact(await manageProductRails(actor,{product_id:product,payment_rails:off}));
  await expect(manageProductRails(actor,blocked)).rejects.toThrow(/usable payment rail/);
  expect(receipts.size).toBe(0);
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

describe("publication proof",()=>{
 it("blocks paid drafts with no ready rail even while inactive",async()=>{
  snapshots.get(draft).saved=off;
  expect(await readPublicationRailProof(draft,"physical","one_time")).toMatchObject({effective:off,blockers:["payment_rail_unavailable"]});
 });
 it("binds effective rails, exact publication state and configuration for a paid draft",async()=>{
  const result=await readPublicationState(draft);
  expect(result.product).toMatchObject({id:draft,product_kind:"physical",billing_model:"one_time"});
  expect(result.proof).toMatchObject({revision:rev,configuration_revision:cfg,publication_revision:"d".repeat(32),effective:{hitpay:true,whatsapp:false,duitnow:true},blockers:[]});
  expect(result.proof.rails).toHaveLength(3);
  expect(result.proof.rails.find(r=>r.rail==="whatsapp")).toMatchObject({saved:true,global_enabled:false,effective:false,reason:"global_disabled"});
 });
 it("allows free and external products without contacting a payment provider",async()=>{
  const snapshot=snapshots.get(draft);
  snapshot.paid=false;
  Object.assign(snapshot.product,{product_kind:"digital_download",billing_model:"free",price_cents:0,product_variants:[]});
  expect(await readPublicationRailProof(draft,"digital_download","free")).toMatchObject({effective:off,blockers:[]});
  Object.assign(snapshot.product,{product_kind:"external_link",billing_model:"one_time",external_url:"https://partner.example.test/gear"});
  expect(await readPublicationRailProof(draft,"external_link","one_time")).toMatchObject({effective:off,blockers:[]});
  expect(h.settings).not.toHaveBeenCalled();
 });
 it.each(["product_variants","product_packages"])("rejects a free product with positive %s pricing",async(field)=>{
  const snapshot=snapshots.get(draft);
  Object.assign(snapshot.product,{product_kind:"digital_download",billing_model:"free",price_cents:0,product_variants:[],product_packages:[]});
  snapshot.product[field]=[{id:"paid-child",price_cents:900}];
  snapshot.paid=true;
  expect(await readPublicationRailProof(draft,"digital_download","free")).toMatchObject({blockers:["free_price_not_zero"]});
 });
 it("ignores caller kind and billing overrides when persisted paid state needs a provider",async()=>{
  snapshots.get(draft).saved=off;
  expect(await readPublicationRailProof(draft,"external_link","free")).toMatchObject({blockers:["payment_rail_unavailable"]});
  expect(h.settings).toHaveBeenCalledTimes(1);
 });
 it("rejects a boost whose saved flags violate HitPay-only policy",async()=>{
  snapshots.get(draft).boost=true;
  expect(await readPublicationRailProof(draft,"power_up","one_time")).toMatchObject({blockers:["boost_rail_invalid"]});
 });
 it.each(["configuration_revision","publication_revision"])("refuses proof if %s changes during provider resolution",async(field)=>{
  h.settings.mockImplementationOnce(async()=>{snapshots.get(draft)[field]=next;return {};});
  await expect(readPublicationRailProof(draft,"physical","one_time")).rejects.toThrow("changed");
 });
});
