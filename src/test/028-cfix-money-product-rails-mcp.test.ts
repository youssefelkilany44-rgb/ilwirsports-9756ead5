// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  userId: "11111111-1111-4111-8111-111111111111",
  roleRpc: vi.fn(async (_name: string, args: { _user_id: string; _role: string }) => ({
    data: args._user_id === h.userId &&
      (h.roles.includes(args._role) || (args._role === "admin" && h.roles.includes("super_admin"))), error: null,
  })),
  rpc: vi.fn(async (_name: string, _params: unknown): Promise<{ data: { ok: boolean } | null; error: { message: string } | null }> => ({ data: { ok: true }, error: null })),
  railRevision: "a".repeat(32),
  railActive:true,
  railConfigRevision: "b".repeat(32),
  railSaved: {hitpay:true,whatsapp:true,duitnow:true},
  railError: null as {message:string;code?:string}|null,
  railRpc: vi.fn<(name:string,args:Record<string,unknown>)=>Promise<{data:unknown;error:{message:string;code?:string}|null}>>(),
  directError: null as { message: string } | null,
  directUpdate: vi.fn(),
  productPrice: 1000,
  createDraft: vi.fn(async () => ({ id: "55555555-5555-4555-8555-555555555555", slug: "test-product" })),
  publicationPreview: vi.fn(),
  publish: vi.fn(async () => ({})),
  setVariants: vi.fn(async () => ({})),
  redeem: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (value: unknown) => value }));
vi.mock("@/lib/mcp/tools/_confirm-token", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/mcp/tools/_confirm-token")>(),
  redeemConfirmTokens: h.redeem,
}));
vi.mock("@/integrations/supabase/client.server",()=>({
 supabaseAdmin:{from:(table:string)=>{if(table!=="user_roles")throw new Error("Unexpected staff read");return {select:()=>({eq:async(_key:string,id:string)=>({data:id===h.userId?h.roles.map(role=>({role})):[],error:null})})};}}
}));
vi.mock("@/lib/hitpay-runtime.server",()=>({
 supabaseRuntimeDb:()=>({rpc:h.railRpc}),
 resolvePaymentRailSettings:async()=>({hitpayEnabled:true,whatsappEnabled:true,duitnowEnabled:true,hitpayConfigured:true,whatsappConfigured:true,duitnowConfigured:true,domainRules:{store:{hitpay:true,whatsapp:true,duitnow:true},boosts:{hitpay:true,whatsapp:false,duitnow:false}}})
}));
vi.mock("@/lib/mcp/tools/store-create-product-from-json", () => ({ slugifyProductTitle: () => "test-product" }));
vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: h.createDraft, previewProductPublication: h.publicationPreview,
  publishProduct: h.publish, setVariants: h.setVariants,
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseForUser: () => ({ rpc: h.roleRpc }),
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (data: unknown, key?:string) => ({ structuredContent: key==="result"?{result:data}:data }),
  supabaseServiceRole: () => ({
    rpc: h.rpc,
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        limit: () => chain,
        maybeSingle: async () => table === "products"
          ? { data: { id: "55555555-5555-4555-8555-555555555555", title: "Test product", product_kind: "physical", price_cents: h.productPrice, is_active: true, payment_rails: { hitpay: true, whatsapp: true, duitnow: true } }, error: null }
          : { data: null, error: null },
        update: (value: unknown) => { h.directUpdate(value); return chain; },
        insert: async () => ({ error: null }),
        then: (resolve: (value: unknown) => void) => resolve({ error: h.directError }),
      };
      return chain;
    },
  }),
}));

import setRailsTool from "@/lib/mcp/tools/admin-set-product-payment-rails";
import createTool from "@/lib/mcp/tools/admin-create-advanced-product";
type Tool = { handler(input: Record<string, unknown>, context: object): Promise<{ isError?: boolean; structuredContent: { error: { code: string; message: string }; payment_rails?: unknown;result?:unknown } }> };
const actor = "11111111-1111-4111-8111-111111111111";
const product = "55555555-5555-4555-8555-555555555555";
const rails = { hitpay: true, whatsapp: false, duitnow: true };
const PUBLICATION_TOKEN = "publication-specific-token-from-persisted-state";
const staffContext = () => ({ isAuthenticated: () => true, getUserId: () => h.userId, getToken: () => "test-user-token" });

beforeEach(() => {
  vi.clearAllMocks();
  h.roles = ["admin"];
  h.userId = actor;
  h.directError = null;
  h.productPrice = 1000;
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","unit-test-only-not-a-production-credential");
  h.railActive=true;h.railRevision="a".repeat(32);h.railConfigRevision="b".repeat(32);h.railSaved={hitpay:true,whatsapp:true,duitnow:true};h.railError=null;
  h.railRpc.mockReset().mockImplementation(async(name,args)=>{
    if(name==="admin_product_rail_snapshot_v1")return {data:{product_id:product,revision:h.railRevision,configuration_revision:h.railConfigRevision,paid:true,active:h.railActive,boost:false,saved:h.railSaved},error:null};
    if(name==="admin_confirm_product_payment_rails_v1"){
      if(h.railError)return {data:null,error:h.railError};
      h.railSaved=args.p_rails as typeof h.railSaved;h.railRevision="c".repeat(32);
      return {data:{audit_id:"99999999-9999-4999-8999-999999999999",replayed:false,revision:h.railRevision},error:null};
    }
    throw new Error("Unexpected rail RPC "+name);
  });
  h.rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  h.setVariants.mockReset().mockResolvedValue({});
  h.createDraft.mockReset().mockImplementation(async()=>{h.railActive=false;return {id:product,slug:"test-product"};});
  h.publicationPreview.mockReset().mockImplementation(async()=>({
    product_id:product,title:"Test product",publishable:true,reasons:[],
    publication_revision:"d".repeat(32),configuration_revision:h.railConfigRevision,
    effective_payment_rails:{...h.railSaved},payment_rail_diagnostics:[],
    confirm_token:PUBLICATION_TOKEN,next_action:"Approve this exact publication before confirming.",
  }));
});

afterEach(()=>vi.unstubAllEnvs());
async function previewRails(next=rails){
  const r=await (setRailsTool as unknown as Tool).handler({product_id:product,payment_rails:next},staffContext());
  expect(r.isError).not.toBe(true);
  const preview=r.structuredContent.result as {current:{revision:string;configuration_revision:string};confirm_token:string;state:string};
  expect(preview.state).toBe("preview");
  return {product_id:product,payment_rails:next,revision:preview.current.revision,configuration_revision:preview.current.configuration_revision,confirm_token:preview.confirm_token};
}
describe("MCP product rail audit boundary", () => {
  it.each(["admin", "super_admin", "store_manager"])(
    "uses the real has_role semantics for an authorized %s",
    async (role) => {
      h.roles = [role];
      const input=await previewRails();
      const result=await (setRailsTool as unknown as Tool).handler(input,staffContext());
      expect(result.isError).not.toBe(true);
      expect(h.roleRpc).toHaveBeenCalledWith("has_role", {
        _user_id: actor, _role: role === "super_admin" ? "admin" : role,
      });
      expect(h.railRpc).toHaveBeenCalledWith("admin_confirm_product_payment_rails_v1",expect.objectContaining({p_actor:actor,p_product_id:product,p_rails:rails,p_revision:input.revision,p_configuration_revision:input.configuration_revision,p_key:expect.stringMatching(/^[a-f0-9]{64}$/)}));
      expect(h.rpc).not.toHaveBeenCalled();
    },
  );

  it("denies a moderator before calling the service-only mutation", async () => {
    h.roles = ["moderator"];
    const result = await (setRailsTool as unknown as Tool).handler({
      product_id: product, payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.railRpc).not.toHaveBeenCalled();
  });

  it("uses the atomic authority for a confirmed rail update", async () => {
    const input=await previewRails();
    expect(h.railRpc.mock.calls.some(c=>c[0]==="admin_confirm_product_payment_rails_v1")).toBe(false);
    const result=await (setRailsTool as unknown as Tool).handler(input,staffContext());
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent.result).toMatchObject({state:"confirmed",read_back:"verified",audit_id:"99999999-9999-4999-8999-999999999999"});
    expect(h.railRpc).toHaveBeenCalledWith("admin_confirm_product_payment_rails_v1",expect.objectContaining({p_actor:actor,p_product_id:product,p_rails:rails,p_revision:input.revision,p_configuration_revision:input.configuration_revision}));
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.directUpdate).not.toHaveBeenCalled();
  });

  it("reports a paid-variant refusal with its specific error code", async () => {
    const input=await previewRails();
    h.railError={message:"product_needs_effective_rail"};
    const result=await (setRailsTool as unknown as Tool).handler(input,staffContext());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("product_needs_a_rail");
  });

  it("rejects legacy confirmations missing revisions without mutation",async()=>{
    const r=await (setRailsTool as unknown as Tool).handler({product_id:product,payment_rails:rails,confirm_token:"token"},staffContext());
    expect(r.structuredContent.error.code).toBe("stale_preview");
    expect(h.railRpc).not.toHaveBeenCalled();
  });
  it("rejects a changed request with the original real signed token",async()=>{
    const input=await previewRails();
    const r=await (setRailsTool as unknown as Tool).handler({...input,payment_rails:{hitpay:false,whatsapp:true,duitnow:false}},staffContext());
    expect(r.isError).toBe(true);
    expect(r.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.railRpc.mock.calls.some(c=>c[0]==="admin_confirm_product_payment_rails_v1")).toBe(false);
  });
  it("rejects an all-disabled active paid product before mutation",async()=>{
    const input=await previewRails({hitpay:false,whatsapp:false,duitnow:false});
    const r=await (setRailsTool as unknown as Tool).handler(input,staffContext());
    expect(r.structuredContent.error.code).toBe("product_needs_a_rail");
    expect(h.railRpc.mock.calls.some(c=>c[0]==="admin_confirm_product_payment_rails_v1")).toBe(false);
  });
  it("leaves a recoverable inactive draft and never publishes or claims rails when saving rails fails", async () => {
    h.directError = { message: "database unavailable" };
    h.railError={message:"database unavailable"};
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(h.createDraft).toHaveBeenCalledTimes(1);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("product_rails_update_failed");
    expect(result.structuredContent.error.message).toContain(product);
    expect(result.structuredContent).not.toHaveProperty("payment_rails");
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.publicationPreview).not.toHaveBeenCalled();
  });

  it("returns a separate publication preview only after draft rails were atomically saved", async () => {
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      product_id:product,payment_rails:rails,status:"draft",is_active:false,requires_publish_confirmation:true,
      publication_preview:{product_id:product,confirm_token:PUBLICATION_TOKEN,effective_payment_rails:rails},
    });
    expect(h.railRpc).toHaveBeenCalledWith("admin_confirm_product_payment_rails_v1",expect.objectContaining({p_actor:actor,p_product_id:product,p_rails:rails}));
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.publicationPreview).toHaveBeenCalledTimes(1);
    expect(h.publicationPreview).toHaveBeenCalledWith({productId:product},expect.objectContaining({userId:actor}));
    const writeIndex=h.railRpc.mock.calls.findIndex(c=>c[0]==="admin_confirm_product_payment_rails_v1");
    expect(writeIndex).toBeGreaterThanOrEqual(0);
    expect(h.railRpc.mock.invocationCallOrder[writeIndex]).toBeLessThan(h.publicationPreview.mock.invocationCallOrder[0]);
    expect(h.railActive).toBe(false);
  });

  it("preserves the draft and refuses publication when variant save fails", async () => {
    h.setVariants.mockRejectedValue(new Error("[product_busy] Product is being edited — retry the variant change."));
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      inventory_count: 3, payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("draft_variants_unconfirmed");
    expect(result.structuredContent.error.message).toContain(product);
    expect(result.structuredContent.error.message).toMatch(/draft.*variant.*retry/i);
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.publicationPreview).not.toHaveBeenCalled();
  });

  it("previews the persisted product only after requested variants are saved, without publishing", async () => {
    const result = await (createTool as unknown as Tool).handler({
      title: "Test product", price_cents: 1000, product_type: "physical", is_published: true,
      inventory_count: 3, payment_rails: rails, confirm_token: "token",
    }, staffContext());
    expect(result.isError).not.toBe(true);
    expect(h.setVariants).toHaveBeenCalledTimes(1);
    expect(h.setVariants).toHaveBeenCalledWith(
      {productId:product,variants:[{stock:3,price_cents:1000}]},expect.objectContaining({userId:actor}),
    );
    expect(h.publish).not.toHaveBeenCalled();
    expect(h.publicationPreview).toHaveBeenCalledTimes(1);
    expect(h.setVariants.mock.invocationCallOrder[0]).toBeLessThan(h.publicationPreview.mock.invocationCallOrder[0]);
    expect(result.structuredContent).toMatchObject({status:"draft",is_active:false,requires_publish_confirmation:true});
    expect(h.railActive).toBe(false);
  });

  it("keeps creation approval separate from the returned publication token",async()=>{
    const input={title:"Test product",price_cents:1000,product_type:"physical",is_published:true,payment_rails:rails};
    const plan=await (createTool as unknown as Tool).handler(input,staffContext());
    expect(plan.isError).not.toBe(true);
    expect(plan.structuredContent).toMatchObject({mode:"preview",publishes_product:false});
    const creationToken=(plan.structuredContent as unknown as {confirm_token:string}).confirm_token;
    expect(typeof creationToken).toBe("string");
    expect(creationToken.length).toBeGreaterThan(0);
    expect(h.redeem).not.toHaveBeenCalled();
    expect(h.createDraft).not.toHaveBeenCalled();
    expect(h.railRpc).not.toHaveBeenCalled();
    expect(h.publicationPreview).not.toHaveBeenCalled();
    expect(h.publish).not.toHaveBeenCalled();

    const created=await (createTool as unknown as Tool).handler({...input,confirm_token:creationToken},staffContext());
    expect(created.isError).not.toBe(true);
    expect(h.redeem).toHaveBeenCalledWith(expect.anything(),{
      actorId:actor,tool:"admin_create_advanced_product",
      entries:[{token:creationToken,target:"test-product",fingerprint:expect.stringMatching(/^[a-f0-9]{64}$/)}],
    });
    expect(h.createDraft).toHaveBeenCalledTimes(1);
    expect(created.structuredContent).toMatchObject({
      status:"draft",is_active:false,requires_publish_confirmation:true,
      publication_preview:{product_id:product,confirm_token:PUBLICATION_TOKEN},
    });
    expect(PUBLICATION_TOKEN).not.toBe(creationToken);
    expect(h.publish).not.toHaveBeenCalled();
  });

  it("creates a plain draft without preparing or applying publication",async()=>{
    const result=await (createTool as unknown as Tool).handler({
      title:"Test product",price_cents:1000,product_type:"physical",is_published:false,
      payment_rails:rails,confirm_token:"creation-token",
    },staffContext());
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      product_id:product,status:"draft",is_active:false,requires_publish_confirmation:false,payment_rails:rails,
    });
    expect(result.structuredContent).not.toHaveProperty("publication_preview");
    expect(h.createDraft).toHaveBeenCalledTimes(1);
    expect(h.publicationPreview).not.toHaveBeenCalled();
    expect(h.publish).not.toHaveBeenCalled();
  });

  it("keeps a saved draft recoverable when publication preview is unavailable",async()=>{
    h.publicationPreview.mockRejectedValueOnce(new Error("Snapshot unavailable"));
    const result=await (createTool as unknown as Tool).handler({
      title:"Test product",price_cents:1000,product_type:"physical",is_published:true,
      payment_rails:rails,confirm_token:"creation-token",
    },staffContext());
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toMatchObject({
      product_id:product,status:"draft",is_active:false,requires_publish_confirmation:true,
      publish_blocked_reason:expect.stringContaining("fresh publication preview"),
    });
    expect(result.structuredContent).not.toHaveProperty("publication_preview");
    expect(h.createDraft).toHaveBeenCalledTimes(1);
    expect(h.publish).not.toHaveBeenCalled();
  });
});
