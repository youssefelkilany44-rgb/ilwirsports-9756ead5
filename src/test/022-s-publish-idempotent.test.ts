/**
 * 022 / lane S — publication operation identity and effect ownership.
 * The real authority signs approvals and consumes strict SQL receipts. The
 * database fixture represents committed rows; native tests prove unique-index
 * concurrency and rollback instead of simulating those locks here.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpc: vi.fn(), from: vi.fn(), published: vi.fn(), unpublished: vi.fn(),
  audits: [] as any[], current: null as any, publicationRevision: "c".repeat(32), generation: 0,
}));

vi.mock("@/lib/store/product-rail-management.server",()=>({
  readPublicationState:vi.fn(async()=>({product:structuredClone(state.current),proof:{
    revision:"a".repeat(32),configuration_revision:"b".repeat(32),publication_revision:state.publicationRevision,
    effective:{hitpay:true,whatsapp:false,duitnow:false},blockers:[],rails:[],
  }})),
  readPublicationSnapshot:vi.fn(async()=>({product:structuredClone(state.current),publication_revision:state.publicationRevision})),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state }));
vi.mock("@/lib/staff-guard.server", () => ({
  STORE_WRITE_ROLES: ["admin", "store_manager"],
  assertStaff: vi.fn(async () => ["admin"]),
  StaffAccessError: class StaffAccessError extends Error {},
}));
vi.mock("@/lib/store/publish-effects.server", () => ({
  onProductPublished: state.published, onProductUnpublished: state.unpublished,
}));

const PRODUCT = {
  id: "11111111-1111-4111-8111-111111111111", title: "Home Kit 2026", slug: "home-kit-2026",
  description: "The verified 2026 home shirt with its actual catalog details.",
  product_kind: "physical", billing_model: "one_time", price_cents: 19900, inventory_policy: "finite",
  status: "draft", is_active: false, catalog_visible: false, archived_at: null, draft_of: null,
  product_images: [{ url: "https://cdn.example.test/kit.jpg", alt: "Home kit" }],
  product_variants: [{ size: "M", color: "Red", stock: 4, price_cents: 19900 }],
};
const context = { userId: "admin-1", supabase: state as never };
const publicationAudits=()=>state.audits.filter(row=>row.action==="store.product_publish");
const publicationCalls=()=>state.rpc.mock.calls.filter(([name])=>name==="publish_product_atomic");
const nextRevision=()=> (++state.generation).toString(16).padStart(32,"0");

function install() {
  state.from.mockImplementation((table: string) => {
    const filters=new Map<string,unknown>();
    const result=()=>({data:table==="products"?state.current:table==="store_audit_log"
      ?state.audits.find(row=>row.idempotency_key===filters.get("idempotency_key"))??null:null,error:null});
    const query:any={then:(resolve:any,reject:any)=>Promise.resolve(result()).then(resolve,reject)};
    for(const name of ["select","in","limit","order"])query[name]=()=>query;
    query.eq=(column:string,value:unknown)=>{filters.set(column,value);return query;};
    query.maybeSingle=async()=>result();query.single=async()=>result();
    query.insert=(payload:any)=>{
      if(table==="store_audit_log")state.audits.push(payload);
      else if(table==="products")state.current={...payload,id:PRODUCT.id};
      return query;
    };
    return query;
  });
  state.rpc.mockImplementation(async(name:string,args:Record<string,any>)=>{
    if(name==="unpublish_product_atomic"){
      state.current={...state.current,status:"draft",is_active:false,catalog_visible:false};
      state.publicationRevision=nextRevision();
      return {data:{ok:true},error:null};
    }
    if(name!=="publish_product_atomic")throw new Error("Unexpected RPC: "+name);
    const changed=!(state.current.is_active&&state.current.catalog_visible&&state.current.status==="published");
    if(changed){
      state.current={...state.current,status:"published",is_active:true,catalog_visible:true};
      state.publicationRevision=nextRevision();
    }
    const id="55555555-5555-4555-8555-"+String(publicationAudits().length+1).padStart(12,"0");
    state.audits.push({id,actor:args._actor,action:"store.product_publish",entity:"products",entity_id:args._product_id,
      idempotency_key:args._operation_key,omni_product_request:{request:{version:1,intent:"publish_product",
        product_revision:args._product_revision,configuration_revision:args._configuration_revision,
        publication_revision:args._publication_revision,effective:args._effective,confirmation:args._confirmation},
        changed,after_revision:state.publicationRevision}});
    return {data:{ok:true,audit_id:id,changed,committed_changed:changed,replayed:false,revision:state.publicationRevision},error:null};
  });
}

async function confirmation(){
  const {previewProductPublication}=await import("@/lib/store/product-authority.server");
  const preview=await previewProductPublication({productId:PRODUCT.id},context);
  expect(preview.publishable).toBe(true);
  expect(typeof preview.confirm_token).toBe("string");
  return preview.confirm_token!;
}

beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","022-idempotent-test-only-signing-key");
  state.audits=[];state.current=structuredClone(PRODUCT);state.publicationRevision="c".repeat(32);state.generation=0;
  state.published.mockResolvedValue(undefined);state.unpublished.mockResolvedValue(undefined);
  install();
});
afterEach(()=>vi.unstubAllEnvs());

it("uses exactly one committed audit receipt and runs effects once for one approved publication",async()=>{
  const {publishProduct}=await import("@/lib/store/product-authority.server");
  const token=await confirmation();
  const result=await publishProduct({productId:PRODUCT.id,confirmToken:token},context);
  expect(publicationAudits()).toHaveLength(1);
  expect(result).toMatchObject({audit_id:publicationAudits()[0].id,changed:true,replayed:false,read_back:"verified"});
  expect(publicationAudits()[0].idempotency_key).toEqual(expect.any(String));
  expect(publicationCalls()).toHaveLength(1);
  expect(state.published).toHaveBeenCalledTimes(1);
});

it("returns the original receipt on retry without a second SQL mutation, audit row or effect",async()=>{
  const {publishProduct}=await import("@/lib/store/product-authority.server");
  const token=await confirmation();
  const first=await publishProduct({productId:PRODUCT.id,confirmToken:token},context);
  const replay=await publishProduct({productId:PRODUCT.id,idempotencyKey:token},context);
  expect(replay).toMatchObject({id:PRODUCT.id,audit_id:first.audit_id,replayed:true,changed:false,committed_changed:true});
  expect(publicationAudits()).toHaveLength(1);
  expect(publicationCalls()).toHaveLength(1);
  expect(state.published).toHaveBeenCalledTimes(1);
});

it("a fresh approval after publish → unpublish → publish creates a new committed operation",async()=>{
  const {publishProduct,unpublishProduct}=await import("@/lib/store/product-authority.server");
  const first=await confirmation();
  await publishProduct({productId:PRODUCT.id,confirmToken:first},context);
  await unpublishProduct({productId:PRODUCT.id},context);
  const second=await confirmation();
  expect(second).not.toBe(first);
  await publishProduct({productId:PRODUCT.id,confirmToken:second},context);
  expect(publicationCalls()).toHaveLength(2);
  expect(state.published).toHaveBeenCalledTimes(2);
  expect(publicationAudits()).toHaveLength(2);
  expect(new Set(publicationAudits().map(row=>row.idempotency_key)).size).toBe(2);
});

it("a different approval of already published state gets a no-op receipt without another effect",async()=>{
  const {publishProduct}=await import("@/lib/store/product-authority.server");
  await publishProduct({productId:PRODUCT.id,confirmToken:await confirmation()},context);
  const result=await publishProduct({productId:PRODUCT.id,confirmToken:await confirmation()},context);
  expect(result).toMatchObject({changed:false,committed_changed:false,replayed:false,read_back:"verified"});
  expect(publicationCalls()).toHaveLength(2);
  expect(publicationAudits()).toHaveLength(2);
  expect(new Set(publicationAudits().map(row=>row.idempotency_key)).size).toBe(2);
  expect(state.published).toHaveBeenCalledTimes(1);
});

it("withdraws the product auto-article via unpublish effects when archiving a product", async () => {
  const { previewVisibilityChange, confirmVisibilityChange } = await import("@/lib/store/product-authority.server");
  state.rpc.mockResolvedValue({ data: { changed: true }, error: null });
  const preview = await previewVisibilityChange(
    { productId: PRODUCT.id, mode: "archive" },
    { userId: "admin-1", supabase: state as never },
  );
  await confirmVisibilityChange(
    { productId: PRODUCT.id, mode: "archive", diffHash: preview.diffHash },
    { userId: "admin-1", supabase: state as never },
  );
  expect(state.unpublished).toHaveBeenCalledTimes(1);
  expect(state.unpublished).toHaveBeenCalledWith(PRODUCT.id, { userId: "admin-1" });
});

it("negative control: an archive replay (changed:false) does not repeat the unpublish effects", async () => {
  const { previewVisibilityChange, confirmVisibilityChange } = await import("@/lib/store/product-authority.server");
  const ctx = { userId: "admin-1", supabase: state as never };
  state.rpc.mockResolvedValue({ data: { changed: false }, error: null });
  const preview = await previewVisibilityChange({ productId: PRODUCT.id, mode: "archive" }, ctx);
  await confirmVisibilityChange({ productId: PRODUCT.id, mode: "archive", diffHash: preview.diffHash }, ctx);
  expect(state.unpublished).not.toHaveBeenCalled();
});

it("negative control: a plain draft save runs no unpublish or publish effects", async () => {
  const { createProductDraft } = await import("@/lib/store/product-authority.server");
  await createProductDraft({ title: "Draft kit", slug: "draft-kit", price_cents: 19900 }, { userId: "admin-1", supabase: state as never });
  expect(state.unpublished).not.toHaveBeenCalled();
  expect(state.published).not.toHaveBeenCalled();
});
