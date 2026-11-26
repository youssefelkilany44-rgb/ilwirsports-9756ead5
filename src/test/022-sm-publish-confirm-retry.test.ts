import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {createHash} from "node:crypto";
import type { ToolContext } from "@lovable.dev/mcp-js";
import publishWithConfirmation from "@/lib/mcp/tools/store-publish-product-with-confirmation";
import { CONFIRM_TOKEN_TTL_MS as PUBLISH_CONFIRM_TTL_MS } from "@/lib/mcp/tools/_confirm-token";

const state = vi.hoisted(() => ({
  products: new Map<string, Record<string, unknown>>(),
  auditRows: [] as Array<Record<string, unknown>>,
  db: { from: vi.fn(), rpc: vi.fn() },
  publishEffects: vi.fn(),
  actorId: "staff-1",
  usedNonces: new Set<string>(),
  mcpStaffAllowed: true,
  authorityStaffAllowed: true,
  fromCalls: 0,
  publishRpcCalls: 0,
  configurationRevision: "b".repeat(32),
}));

vi.mock("@/lib/store/product-rail-management.server",()=>({
  readPublicationState:vi.fn(async(id:string)=>{
    const current=publicationSnapshot(id);
    return {product:current.product,proof:{revision:"a".repeat(32),configuration_revision:state.configurationRevision,
      publication_revision:current.publication_revision,effective:{hitpay:true,whatsapp:false,duitnow:false},blockers:[],rails:[]}};
  }),
  readPublicationSnapshot:vi.fn(async(id:string)=>publicationSnapshot(id)),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.db }));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (value: unknown, key: string) => {
    const schemas = publishWithConfirmation.outputSchema;
    if (!schemas || !(key in schemas)) throw new Error("Undeclared structured output " + key);
    const schema = schemas[key as keyof typeof schemas];
    schema.parse(value);
    return { structuredContent: value };
  },
  supabaseServiceRole: () => state.db,
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: async () =>
    state.mcpStaffAllowed
      ? { ok: true, userId: state.actorId, role: "admin" }
      : { ok: false, code: "forbidden", error: "Staff access required." },
  guardStaffError: (guard: { code: string; error: string }) => ({
    isError: true,
    structuredContent: { error: { code: guard.code, message: guard.error } },
  }),
}));

vi.mock("@/lib/staff-guard.server", () => {
  class StaffAccessError extends Error {}
  return {
    STORE_WRITE_ROLES: ["admin", "store_manager"],
    StaffAccessError,
    assertStaff: async (userId: string) => {
      if (!state.authorityStaffAllowed || !["staff-1","staff-2"].includes(userId)) throw new StaffAccessError();
      return ["admin"];
    },
  };
});

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({
  logAdminMutation: vi.fn(async () => undefined),
}));

vi.mock("@/lib/store/publish-effects.server", () => ({
  onProductPublished: state.publishEffects,
  onProductUnpublished: vi.fn(),
}));

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PRODUCT_ID = "22222222-2222-4222-8222-222222222222";

type PublishInput = {
  product_id: string;
  confirm_token?: string;
  apply_draft_id?: string;
  trace_id?: string | null;
};

type PublishHandler = (input: PublishInput, ctx: ToolContext) => Promise<unknown>;
const handlePublish = publishWithConfirmation.handler as unknown as PublishHandler;
const ctx = {
  isAuthenticated: () => true,
  getToken: () => "test-token",
  getUserId: () => "staff-1",
} as unknown as ToolContext;

function product(id: string): Record<string, unknown> {
  return {
    id,
    title: "ILWIR Training Jersey",
    slug: id === PRODUCT_ID ? "ilwir-training-jersey" : "ilwir-away-jersey",
    description: "A verified product description with its actual catalog details.",
    price_cents: 12900,
    currency: "MYR",
    product_kind: "physical",
    billing_model: "one_time",
    inventory_policy: "finite",
    external_url: null,
    is_active: false,
    status: "draft",
    catalog_visible: false,
    archived_at: null,
    draft_of: null,
    product_images: [{ url: "https://cdn.example.test/jersey.webp", alt: "Training jersey" }],
    product_variants: [{ size: "M", color: "Black", stock: 4, price_cents: 12900 }],
    product_digital_assets: [],
  };
}

function publicationSnapshot(id:string){
  const row=state.products.get(id);
  if(!row)throw new Error("publication state unavailable");
  return {product:structuredClone(row),publication_revision:createHash("md5").update(JSON.stringify(row)).digest("hex")};
}

function atomicPublish(args:Record<string,any>){
  state.publishRpcCalls+=1;
  const id=String(args._product_id),current=state.products.get(id);
  if(!current)return {data:{ok:false,reasons:["product_not_found"]},error:null};
  const changed=!(current.is_active===true&&current.catalog_visible===true&&current.status==="published");
  if(changed)state.products.set(id,{...current,is_active:true,status:"published",catalog_visible:true});
  const revision=publicationSnapshot(id).publication_revision;
  const auditId="55555555-5555-4555-8555-"+String(state.auditRows.length+1).padStart(12,"0");
  state.usedNonces.add(args._confirmation.nonce);
  state.auditRows.push({id:auditId,actor:args._actor,action:"store.product_publish",entity:"products",entity_id:id,
    idempotency_key:args._operation_key,omni_product_request:{request:{version:1,intent:"publish_product",
      product_revision:args._product_revision,configuration_revision:args._configuration_revision,
      publication_revision:args._publication_revision,effective:args._effective,confirmation:args._confirmation},
      changed,after_revision:revision}});
  return {data:{ok:true,audit_id:auditId,replayed:false,changed,committed_changed:changed,revision},error:null};
}

function makeQuery(table: string) {
  const filters = new Map<string, unknown>();
  const query = {
    select: () => query,
    eq: (column: string, value: unknown) => {
      filters.set(column, value);
      return query;
    },
    order: () => query,
    limit: async () => result(),
    maybeSingle: async () => result(),
    single: async () => result(),
    insert: async (row: Record<string, unknown>) => {
      if (table === "mcp_confirm_token_uses") {
        throw new Error("Publication nonce redemption belongs inside the SQL transaction");
      }
      if (table === "store_audit_log") {
        const key = row.idempotency_key;
        if (state.auditRows.some((existing) => existing.idempotency_key === key)) {
          return { data: null, error: { code: "23505", message: "duplicate idempotency key" } };
        }
        state.auditRows.push({ id: `audit-${state.auditRows.length + 1}`, ...row });
      }
      return { data: null, error: null };
    },
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject),
  };

  function result() {
    if (table === "products") {
      return { data: state.products.get(String(filters.get("id"))) ?? null, error: null };
    }
    if (table === "store_audit_log") {
      const row = state.auditRows.find((entry) => entry.idempotency_key === filters.get("idempotency_key"));
      return {
        data: row ?? null,
        error: null,
      };
    }
    if (table === "product_ai_drafts") return { data: [], error: null };
    return { data: null, error: null };
  }

  return query;
}

function structured(result: unknown): Record<string, unknown> {
  const value = (result as { structuredContent?: unknown }).structuredContent;
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function errorCode(result: unknown): unknown {
  const content = structured(result);
  const error = content.error;
  return error && typeof error === "object" ? (error as Record<string, unknown>).code : undefined;
}

async function previewToken(productId = PRODUCT_ID): Promise<string> {
  const result = await handlePublish({ product_id: productId }, ctx);
  const token = structured(result).confirm_token;
  if (typeof token !== "string") throw new Error("publish preview did not return a confirmation token");
  return token;
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "022-sm-test-only-signing-key");
  state.products.clear();
  state.products.set(PRODUCT_ID, product(PRODUCT_ID));
  state.products.set(OTHER_PRODUCT_ID, product(OTHER_PRODUCT_ID));
  state.auditRows = [];
  state.actorId = "staff-1";
  state.usedNonces = new Set();
  state.mcpStaffAllowed = true;
  state.authorityStaffAllowed = true;
  state.fromCalls = 0;
  state.publishRpcCalls = 0;
  state.configurationRevision="b".repeat(32);
  state.publishEffects.mockReset().mockResolvedValue(undefined);
  state.db.from.mockImplementation((table: string) => {
    state.fromCalls += 1;
    return makeQuery(table);
  });
  state.db.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name !== "publish_product_atomic") {
      return { data: null, error: { code: "42883", message: "unexpected RPC" } };
    }
    return atomicPublish(args);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("replays a signed confirm token through the real publish authority exactly once", async () => {
  const token = await previewToken();
  expect(token.split(".")).toHaveLength(6);

  const first = await handlePublish({ product_id: PRODUCT_ID, confirm_token: token }, ctx);
  expect(errorCode(first)).toBeUndefined();
  expect(state.products.get(PRODUCT_ID)).toMatchObject({ status: "published", is_active: true, catalog_visible: true });
  expect(state.publishRpcCalls).toBe(1);
  expect(state.auditRows.filter((row) => row.action === "store.product_publish")).toHaveLength(1);
  expect(state.publishEffects).toHaveBeenCalledTimes(1);
  expect(structured(first)).toMatchObject({published:true,committed_published:true,changed:true,replayed:false,read_back:"verified"});
  expect(state.usedNonces.size).toBe(1);

  // A token authorizes one commit; an authenticated retry can read its receipt.
  const replay = await handlePublish({ product_id: PRODUCT_ID, confirm_token: token }, ctx);
  expect(errorCode(replay)).toBeUndefined();
  expect(structured(replay)).toMatchObject({published:true,committed_published:true,changed:false,replayed:true,
    audit_id:structured(first).audit_id,read_back:"verified"});
  expect(state.publishRpcCalls).toBe(1);
  expect(state.auditRows.filter((row) => row.action === "store.product_publish")).toHaveLength(1);
  expect(state.publishEffects).toHaveBeenCalledTimes(1);
});

it("refuses a token minted for another authorized staff member before the publication RPC", async () => {
  const token = await previewToken();
  state.actorId = "staff-2";

  const result = await handlePublish({ product_id: PRODUCT_ID, confirm_token: token }, ctx);

  expect(errorCode(result)).toBe("confirm_token_invalid");
  expect(state.publishRpcCalls).toBe(0);
  expect(state.auditRows).toHaveLength(0);
  expect(state.products.get(PRODUCT_ID)).toMatchObject({ status: "draft", is_active: false });
});

it("rejects a changed product snapshot before the publication RPC", async () => {
  const token = await previewToken();
  const current = state.products.get(PRODUCT_ID);
  if (!current) throw new Error("fixture product missing");
  state.products.set(PRODUCT_ID, { ...current, price_cents: 15900 });

  const result = await handlePublish({ product_id: PRODUCT_ID, confirm_token: token }, ctx);

  expect(errorCode(result)).toBe("confirm_token_stale");
  expect(state.publishRpcCalls).toBe(0);
  expect(state.auditRows).toHaveLength(0);
  expect(state.publishEffects).not.toHaveBeenCalled();
});

it("rejects an expired signed token for new work before the publication RPC", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-23T00:00:00.000Z"));
  const token = await previewToken();
  vi.setSystemTime(new Date(Date.now() + PUBLISH_CONFIRM_TTL_MS + 1));

  const result = await handlePublish({ product_id: PRODUCT_ID, confirm_token: token }, ctx);

  expect(errorCode(result)).toBe("confirm_token_expired");
  expect(state.publishRpcCalls).toBe(0);
  expect(state.auditRows).toHaveLength(0);
});

it("rejects a token presented for a different product identity", async () => {
  const token = await previewToken();

  const result = await handlePublish({ product_id: OTHER_PRODUCT_ID, confirm_token: token }, ctx);

  expect(errorCode(result)).toBe("confirm_token_invalid");
  expect(state.publishRpcCalls).toBe(0);
  expect(state.auditRows).toHaveLength(0);
  expect(state.products.get(OTHER_PRODUCT_ID)).toMatchObject({ status: "draft", is_active: false });
});

it("refuses a denied staff caller before any store read or authority write", async () => {
  state.mcpStaffAllowed = false;
  const readsBefore = state.fromCalls;

  const result = await handlePublish({ product_id: PRODUCT_ID, confirm_token: "untrusted" }, ctx);

  expect(errorCode(result)).toBe("forbidden");
  expect(state.fromCalls).toBe(readsBefore);
  expect(state.publishRpcCalls).toBe(0);
  expect(state.auditRows).toHaveLength(0);
});

it("rejects a changed payment configuration revision before the publication RPC",async()=>{
 const token=await previewToken();
 state.configurationRevision="c".repeat(32);
 const result=await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 expect(errorCode(result)).toBe("confirm_token_stale");
 expect(state.publishRpcCalls).toBe(0);
});

it("reconciles a lost response from a committed transaction with no second commit or effect",async()=>{
 const token=await previewToken();
 state.db.rpc.mockImplementationOnce(async(_name:string,args:Record<string,unknown>)=>{
  atomicPublish(args);
  return {data:null,error:{message:"connection lost after commit"}};
 });
 const uncertain=await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 expect(errorCode(uncertain)).toBe("publication_result_unavailable");
 const recovered=await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 expect(errorCode(recovered)).toBeUndefined();
 expect(structured(recovered)).toMatchObject({published:true,committed_published:true,changed:false,replayed:true,read_back:"verified"});
 expect(state.publishRpcCalls).toBe(1);
 expect(state.auditRows).toHaveLength(1);
 expect(state.usedNonces.size).toBe(1);
 expect(state.publishEffects).not.toHaveBeenCalled();
});

it("allows an expired authentic token to read its committed receipt",async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-25T00:00:00Z"));
 const token=await previewToken();
 const first=await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 vi.setSystemTime(Date.now()+PUBLISH_CONFIRM_TTL_MS+1);
 const retry=await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 expect(errorCode(retry)).toBeUndefined();
 expect(structured(retry)).toMatchObject({replayed:true,changed:false,audit_id:structured(first).audit_id});
 expect(state.publishRpcCalls).toBe(1);
 expect(state.publishEffects).toHaveBeenCalledTimes(1);
});

it("rechecks authority permission before disclosing a previously committed receipt",async()=>{
 const token=await previewToken();
 await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 state.authorityStaffAllowed=false;
 const readsBefore=state.fromCalls;
 const retry=await handlePublish({product_id:PRODUCT_ID,confirm_token:token},ctx);
 expect(errorCode(retry)).toBe("STAFF_REQUIRED");
 expect(state.fromCalls).toBe(readsBefore);
 expect(state.publishRpcCalls).toBe(1);
 expect(state.auditRows).toHaveLength(1);
});
