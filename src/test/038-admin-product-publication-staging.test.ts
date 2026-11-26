// @vitest-environment node
/**
 * Real admin upsert handler with the server-function transport and database
 * boundary mocked. No schema or staging helper is substituted. This fixture
 * models visibility changing after the pre-read; native publication tests own
 * PostgreSQL transaction/lock behavior.
 */
import {beforeEach, describe, expect, it, vi} from "vitest";
import {upsertProduct} from "@/lib/admin.functions";
import {saveProductWithContent} from "@/lib/store-product-save";

const h=vi.hoisted(()=>({
  current:null as any,
  afterPreRead:null as null|(()=>void),
  readError:null as null|{message:string;code?:string},
  writes:[] as Array<{op:string;payload:Record<string,unknown>;filters:Map<string,unknown>}>,
  from:vi.fn(),staff:vi.fn(),audit:vi.fn(),unpublish:vi.fn(),publish:vi.fn(),preview:vi.fn(),syncArticle:vi.fn(),
}));

vi.mock("@tanstack/react-start",()=>({
  createServerFn:()=>{
    let validate=(value:unknown)=>value;
    const chain:any={
      middleware:()=>chain,
      inputValidator:(validator:(value:unknown)=>unknown)=>{validate=validator;return chain;},
      handler:(handler:(request:any)=>unknown)=>(request:any)=>handler({...request,data:validate(request.data)}),
    };
    return chain;
  },
  createServerOnlyFn:(fn:unknown)=>fn,
}));
vi.mock("@/integrations/supabase/auth-middleware",()=>({requireSupabaseAuth:{}}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{from:h.from}}));
vi.mock("@/lib/staff-guard.server",()=>({
  assertStaff:h.staff,getRoles:vi.fn(async()=>["admin"]),STORE_WRITE_ROLES:["admin","store_manager"],
}));
vi.mock("@/lib/admin-audit.server",()=>({writeAdminAudit:h.audit}));
vi.mock("@/lib/store/product-authority.server",()=>({
  unpublishProduct:h.unpublish,publishProduct:h.publish,previewProductPublication:h.preview,
}));
vi.mock("@/lib/store/publish-effects.server",()=>({syncProductArticleVisibility:h.syncArticle}));
vi.mock("@/lib/product-article.functions",()=>({isProductPurchasable:(row:any)=>row.is_active===true}));
// The admin module contains other server functions. Their remote collaborators
// are unrelated to product staging and must not initialize network clients here.
vi.mock("@/lib/notify-best-effort",()=>({notifyCustomerBestEffort:vi.fn()}));
vi.mock("@/lib/restock-reconciliation.server",()=>({restockOrderItemsOrThrow:vi.fn()}));
vi.mock("@/lib/store/order-entitlement-fulfilment.server",()=>({
  entitlementOnlyFulfilmentRefusal:vi.fn(),isPhysicalFulfilmentAction:vi.fn(),
}));
vi.mock("@/lib/store/merchant-order-line-kinds.server",()=>({attachVerifiedOrderItemKinds:vi.fn()}));
vi.mock("@/lib/require-admin.server",()=>({hasAdminAuthority:vi.fn()}));
vi.mock("@/lib/admin-aggregates.server",()=>({callAdminAggregate:vi.fn()}));

const PRODUCT="11111111-1111-4111-8111-111111111111";
const ACTOR="33333333-3333-4333-8333-333333333333";
const context={userId:ACTOR,supabase:{}};
const input={id:PRODUCT,title:"Verified Training Jersey",slug:"verified-training-jersey",
  description:"A verified training jersey with its actual catalog details.",price_cents:12900,
  product_kind:"physical",billing_model:"one_time",inventory_policy:"finite"};
const liveFaq=[{q:"What is included?",a:"The existing public product description and care guide."}];
const newFaq=[{q:"How is it cared for?",a:"The approved care directions are shown on the product label."}];
const newPillars={respect:"Follow the verified product care instructions."};

function product(active=false){
  return {...input,is_active:active,status:active?"published":"draft",catalog_visible:active,
    faq:structuredClone(liveFaq),pillars:{respect:"Existing public product values."},
    product_images:[{url:"https://cdn.example.test/jersey.webp",position:0}],
    product_variants:[{size:"M",color:"Black"}]};
}

function query(table:string){
  let op="select";
  let payload:Record<string,unknown>={};
  const filters=new Map<string,unknown>();
  let applied=false;
  let cached:unknown;
  function result(){
    if(table==="product_variants"){
      // This is the first awaited read after the existing-product pre-read.
      const race=h.afterPreRead;h.afterPreRead=null;race?.();
      return {data:[],error:null};
    }
    if(table!=="products")throw new Error("Unexpected staging table: "+table);
    if(op==="select")return {data:h.current?structuredClone(h.current):null,error:h.readError};
    if(applied)return cached;
    applied=true;
    if(op==="update"){
      if(!h.current||h.current.id!==filters.get("id"))return cached={data:null,error:{code:"PGRST116",message:"Product not found after pre-read"}};
      h.current={...h.current,...payload};
    }else{
      // Deliberately unsafe database defaults prove the INSERT supplies all
      // private flags; an accidental UPSERT after deletion would expose them.
      h.current={id:PRODUCT,is_active:true,status:"published",catalog_visible:true,...h.current,...payload};
    }
    return cached={data:structuredClone(h.current),error:null};
  }
  const q:any={
    select:()=>q,eq:(column:string,value:unknown)=>{filters.set(column,value);return q;},
    in:()=>q,order:()=>q,limit:()=>q,
    maybeSingle:async()=>result(),single:async()=>result(),
    then:(resolve:(value:unknown)=>unknown,reject:(reason:unknown)=>unknown)=>Promise.resolve(result()).then(resolve,reject),
  };
  for(const method of ["insert","update","upsert"]){
    q[method]=(value:Record<string,unknown>)=>{
      op=method;payload=structuredClone(value);h.writes.push({op:method,payload,filters});return q;
    };
  }
  return q;
}

const run=(data:Record<string,unknown>)=>(upsertProduct as unknown as (request:any)=>Promise<any>)({data,context});
function expectExistingWriteHasNoVisibility(){
  expect(h.writes).toHaveLength(1);
  expect(h.writes[0].op).toBe("update");
  expect(h.writes[0].filters.get("id")).toBe(PRODUCT);
  for(const key of ["id","is_active","status","catalog_visible"])
    expect(h.writes[0].payload).not.toHaveProperty(key);
  expect(h.publish).not.toHaveBeenCalled();
  expect(h.preview).not.toHaveBeenCalled();
}

beforeEach(()=>{
  vi.clearAllMocks();h.current=product();h.afterPreRead=null;h.readError=null;h.writes=[];
  h.from.mockImplementation(query);h.staff.mockResolvedValue(["admin"]);
  h.audit.mockResolvedValue(undefined);h.syncArticle.mockResolvedValue(undefined);
  h.unpublish.mockImplementation(async()=>{
    h.current={...h.current,is_active:false,status:"draft",catalog_visible:false};return h.current;
  });
});

describe("admin publication staging preserves authority-owned visibility",()=>{
  it.each([true,false])("does not restore stale visibility when pre-read active=%s changes before the save",async(wasActive)=>{
    h.current=product(wasActive);
    h.afterPreRead=()=>{h.current=product(!wasActive);};
    const saved=await run({...input,title:"Saved staging edit",is_active:true,validation_intent:"stage_publish"});
    expectExistingWriteHasNoVisibility();
    expect(saved).toMatchObject({id:PRODUCT,title:"Saved staging edit",publication_required:true,
      is_active:!wasActive,status:wasActive?"draft":"published",catalog_visible:!wasActive});
    expect(h.unpublish).not.toHaveBeenCalled();
  });

  it("ordinary edits also omit visibility so a stale inactive form cannot withdraw a concurrent publication",async()=>{
    h.afterPreRead=()=>{h.current=product(true);};
    const saved=await run({...input,is_active:false,validation_intent:"edit"});
    expectExistingWriteHasNoVisibility();
    expect(saved).toMatchObject({is_active:true,status:"published",catalog_visible:true,publication_required:false});
    expect(h.unpublish).not.toHaveBeenCalled();
  });

  it("never recreates an identity deleted between pre-read and UPDATE",async()=>{
    h.afterPreRead=()=>{h.current=null;};
    await expect(run({...input,is_active:true,validation_intent:"stage_publish"})).rejects.toThrow("Product not found after pre-read");
    expectExistingWriteHasNoVisibility();
    expect(h.current).toBeNull();
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.unpublish).not.toHaveBeenCalled();
  });

  it("creates a private draft even when a new save requests publication and the database defaults are public",async()=>{
    h.current=null;
    const {id:_id,...newInput}=input;
    const saved=await run({...newInput,is_active:true,status:"published",catalog_visible:true,validation_intent:"publish"});
    expect(h.writes).toHaveLength(1);
    expect(h.writes[0]).toMatchObject({op:"insert",payload:{is_active:false,status:"draft",catalog_visible:false}});
    expect(saved).toMatchObject({id:PRODUCT,is_active:false,status:"draft",catalog_visible:false,publication_required:true});
    expect(h.publish).not.toHaveBeenCalled();expect(h.preview).not.toHaveBeenCalled();
  });

  it("keeps incomplete catalog content private for the central publication readiness preview",async()=>{
    h.current=null;
    const {id:_id,...newInput}=input;
    const saved=await run({...newInput,description:"Too short",is_active:true,validation_intent:"stage_publish"});
    expect(saved).toMatchObject({is_active:false,status:"draft",publication_required:true});
    expect(h.publish).not.toHaveBeenCalled();
    // The real authority suite separately asserts description/media/payment
    // blockers; staging must not activate a row while those remain incomplete.
  });

  it.each([
    {field:"faq",value:newFaq},
    {field:"pillars",value:newPillars},
    {field:"faq",value:null},
    {field:"pillars",value:null},
  ])("rejects direct stage_publish content input ($field) before changing or clearing live content",async({field,value})=>{
    h.current=product(true);
    const before=structuredClone(h.current);
    await expect(run({...input,is_active:true,validation_intent:"stage_publish",[field]:value}))
      .rejects.toThrow("Save FAQ and pillar edits in the private content draft before publication review.");
    expect(h.writes).toHaveLength(0);
    expect(h.current).toEqual(before);
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.syncArticle).not.toHaveBeenCalled();
    expect(h.unpublish).not.toHaveBeenCalled();
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.preview).not.toHaveBeenCalled();
  });

  it("delegates an explicit withdrawal after the field save instead of writing visibility itself",async()=>{
    h.current=product(true);
    const saved=await run({...input,is_active:false,validation_intent:"edit"});
    expectExistingWriteHasNoVisibility();
    expect(h.unpublish).toHaveBeenCalledWith({productId:PRODUCT},context);
    expect(saved).toMatchObject({is_active:false,status:"draft",catalog_visible:false});
  });

  it("refuses denied staff before a product read or write",async()=>{
    h.staff.mockRejectedValueOnce(new Error("Staff access required"));
    await expect(run({...input,validation_intent:"stage_publish"})).rejects.toThrow("Staff access required");
    expect(h.from).not.toHaveBeenCalled();expect(h.writes).toHaveLength(0);
  });

  it.each(["missing","unavailable"])("fails closed on an existing identity whose pre-read is %s",async(kind)=>{
    if(kind==="missing")h.current=null;else h.readError={message:"read unavailable"};
    await expect(run({...input,validation_intent:"stage_publish"})).rejects.toThrow();
    expect(h.writes).toHaveLength(0);expect(h.unpublish).not.toHaveBeenCalled();
  });
});

describe("staged publication preserves private FAQ and pillar content",()=>{
  it("saves the private draft verbatim and leaves the live FAQ unchanged",async()=>{
    const savedRow=product(true);
    const saveProduct=vi.fn(async()=>savedRow),saveDraft=vi.fn(async()=>({ok:true}));
    const payload={...input,validation_intent:"stage_publish"};
    const result=await saveProductWithContent({mode:"stage_publish",payload,faq:newFaq,pillars:newPillars,saveProduct,saveDraft});
    expect(saveProduct).toHaveBeenCalledWith(payload);
    expect(saveDraft).toHaveBeenCalledWith({data:{product_id:PRODUCT,faq:newFaq,pillars:newPillars}});
    expect(result.saved.faq).toEqual(liveFaq);
    expect(result.productId).toBe(PRODUCT);
  });

  it("does not report completed staging when the independent private draft save fails",async()=>{
    const saveProduct=vi.fn(async()=>product()),saveDraft=vi.fn(async()=>{throw new Error("private draft unavailable");});
    await expect(saveProductWithContent({mode:"stage_publish",payload:input,faq:newFaq,pillars:newPillars,saveProduct,saveDraft}))
      .rejects.toThrow("private draft unavailable");
    expect(saveProduct).toHaveBeenCalledTimes(1);expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(saveDraft).toHaveBeenCalledWith({data:{product_id:PRODUCT,faq:newFaq,pillars:newPillars}});
  });

  it("never writes or clears private content after the core save is refused",async()=>{
    const saveDraft=vi.fn();
    await expect(saveProductWithContent({mode:"stage_publish",payload:input,faq:newFaq,pillars:newPillars,
      saveProduct:async()=>{throw new Error("core save refused");},saveDraft})).rejects.toThrow("core save refused");
    expect(saveDraft).not.toHaveBeenCalled();
  });
});
