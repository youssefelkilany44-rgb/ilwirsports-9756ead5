// @vitest-environment node
/**
 * Spec 038 publication confirmation contract.
 *
 * Exercises the actual product authority and signed-token implementation. Only
 * the consistent database snapshot and atomic SQL receipt are mocked. Native
 * PostgreSQL tests separately prove locks, one-use redemption, and rollback.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIRM_TOKEN_TTL_MS, fingerprintConfirmState, issueConfirmToken } from "@/lib/mcp/tools/_confirm-token";
import {
  previewProductPublication,
  publishProduct,
  PRODUCT_PUBLICATION_TOOL,
  assertDuePublishReady,
} from "@/lib/store/product-authority.server";

const state = vi.hoisted(() => ({
  allowed: true,
  changed: true,
  current: null as any,
  readback: null as any,
  receipts: new Map<string, Record<string, any>>(),
  db: { from: vi.fn(), rpc: vi.fn() },
  publicationState: vi.fn(),
  publicationSnapshot: vi.fn(),
  publishedEffect: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state.db }));
vi.mock("@/lib/store/product-rail-management.server", () => ({
  readPublicationState: state.publicationState,
  readPublicationSnapshot: state.publicationSnapshot,
}));
vi.mock("@/lib/staff-guard.server", () => {
  class StaffAccessError extends Error {}
  return {
    STORE_WRITE_ROLES: ["admin", "store_manager"],
    StaffAccessError,
    assertStaff: async () => {
      if (!state.allowed) throw new StaffAccessError("Staff access required");
      return ["admin"];
    },
  };
});
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: vi.fn() }));
vi.mock("@/lib/store/publish-effects.server", () => ({
  onProductPublished: state.publishedEffect,
  onProductUnpublished: vi.fn(),
}));

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const ACTOR = "33333333-3333-4333-8333-333333333333";
const OTHER_ACTOR = "44444444-4444-4444-8444-444444444444";
const AUDIT_ID = "55555555-5555-4555-8555-555555555555";
const AFTER_REVISION = "d".repeat(32);
const ctx = { userId: ACTOR, supabase: state.db as never };

function product() {
  return {
    id: PRODUCT_ID,
    title: "ILWIR Training Jersey",
    slug: "ilwir-training-jersey",
    description: "An actual catalog description of the training jersey.",
    price_cents: 12900,
    currency: "MYR",
    product_kind: "physical",
    billing_model: "one_time",
    inventory_policy: "finite",
    status: "draft",
    is_active: false,
    catalog_visible: false,
    archived_at: null,
    draft_of: null,
    metadata: {},
    product_images: [{ id: "image-a", url: "https://cdn.example.test/jersey.webp", alt: "Training jersey" }],
    product_variants: [{ id: "variant-a", size: "M", color: "Black", stock: 4, price_cents: 12900 }],
    product_packages: [],
    product_digital_assets: [],
  };
}

function proof() {
  return {
    revision: "a".repeat(32),
    configuration_revision: "b".repeat(32),
    publication_revision: "c".repeat(32),
    effective: { hitpay: true, whatsapp: false, duitnow: false },
    blockers: [] as string[],
    rails: [
      { rail: "hitpay", saved: true, global_enabled: true, provider_configured: true,
        domain_allowed: true, effective: true, reason: "available" },
      { rail: "whatsapp", saved: true, global_enabled: false, provider_configured: false,
        domain_allowed: true, effective: false, reason: "global_disabled" },
      { rail: "duitnow", saved: false, global_enabled: true, provider_configured: true,
        domain_allowed: true, effective: false, reason: "product_disabled" },
    ],
  };
}

/** The mock accepts the SQL boundary, not a second implementation of its locks. */
function commitReceipt(args: Record<string, any>) {
  const receipt = {
    ok: true,
    audit_id: AUDIT_ID,
    replayed: false,
    changed: state.changed,
    committed_changed: state.changed,
    revision: AFTER_REVISION,
  };
  state.receipts.set(args._operation_key, {
    id: AUDIT_ID,
    actor: args._actor,
    action: "store.product_publish",
    entity: "products",
    entity_id: args._product_id,
    omni_product_request: {
      request: {
        version: 1,
        intent: "publish_product",
        product_revision: args._product_revision,
        configuration_revision: args._configuration_revision,
        publication_revision: args._publication_revision,
        effective: args._effective,
        confirmation: args._confirmation,
      },
      after_revision: AFTER_REVISION,
      changed: state.changed,
    },
  });
  return { data: receipt, error: null };
}

async function previewToken() {
  const preview = await previewProductPublication({ productId: PRODUCT_ID }, ctx);
  expect(preview.publishable).toBe(true);
  expect(typeof preview.confirm_token).toBe("string");
  return preview.confirm_token!;
}

function assertNoCommit() {
  expect(state.db.rpc).not.toHaveBeenCalled();
  expect(state.receipts.size).toBe(0);
  expect(state.publishedEffect).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-25T00:00:00.000Z"));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "038-publication-test-signing-key");
  state.allowed = true;
  state.changed = true;
  state.receipts.clear();
  state.current = { product: product(), proof: proof() };
  state.readback = {
    product: { ...product(), status: "published", is_active: true, catalog_visible: true },
    publication_revision: AFTER_REVISION,
  };
  state.publicationState.mockReset().mockImplementation(async () => structuredClone(state.current));
  state.publicationSnapshot.mockReset().mockImplementation(async () => structuredClone(state.readback));
  state.publishedEffect.mockReset().mockResolvedValue(undefined);
  state.db.from.mockReset().mockImplementation((table: string) => {
    // Publication cannot spend a nonce or write its receipt outside the SQL
    // transaction. Unexpected table access or insert calls fail this fixture.
    if (table !== "store_audit_log") throw new Error(`Unexpected publication table: ${table}`);
    let operationKey: string | undefined;
    const query = {
      select: () => query,
      eq: (column: string, value: string) => {
        if (column === "idempotency_key") operationKey = value;
        return query;
      },
      maybeSingle: async () => ({
        data: operationKey ? state.receipts.get(operationKey) ?? null : null,
        error: null,
      }),
    };
    return query;
  });
  state.db.rpc.mockReset().mockImplementation(async (name: string, args: Record<string, any>) => {
    if (name !== "publish_product_atomic") throw new Error(`Unexpected publication RPC: ${name}`);
    return commitReceipt(args);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Spec 038 exact publication intent", () => {
  it("returns a signed persisted-state preview and diagnostics without a write", async () => {
    const preview = await previewProductPublication({ productId: PRODUCT_ID }, ctx);
    expect(preview).toMatchObject({
      publishable: true,
      product_id: PRODUCT_ID,
      publication_revision: "c".repeat(32),
      configuration_revision: "b".repeat(32),
      payment_rail_diagnostics: state.current.proof.rails,
    });
    expect(preview.confirm_token?.split(".")).toHaveLength(6);
    expect(state.db.from).not.toHaveBeenCalled();
    assertNoCommit();
  });

  it("requires a signed confirmation before reading state or receipts", async () => {
    await expect(publishProduct({ productId: PRODUCT_ID }, ctx))
      .rejects.toMatchObject({ code: "publication_confirmation_required" });
    expect(state.db.from).not.toHaveBeenCalled();
    expect(state.publicationState).not.toHaveBeenCalled();
    assertNoCommit();
  });

  it.each([
    ["actor", OTHER_ACTOR, PRODUCT_ID],
    ["target", ACTOR, OTHER_PRODUCT_ID],
  ])("rejects a cross-%s token before receipt or product disclosure", async (_case, actor, target) => {
    const token = await previewToken();
    state.publicationState.mockClear();
    await expect(publishProduct({ productId: target, confirmToken: token }, { ...ctx, userId: actor }))
      .rejects.toMatchObject({ code: "confirm_token_invalid" });
    expect(state.db.from).not.toHaveBeenCalled();
    expect(state.publicationState).not.toHaveBeenCalled();
    assertNoCommit();
  });

  it("rejects an authentic token issued for a different tool", async () => {
    const token = issueConfirmToken({ actorId: ACTOR, tool: "store_refund_order", target: PRODUCT_ID,
      fingerprint: "e".repeat(64) });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "confirm_token_invalid" });
    expect(state.db.from).not.toHaveBeenCalled();
    assertNoCommit();
  });

  it("does not treat a field-patch confirmation under the same tool as approval to publish", async () => {
    const token = issueConfirmToken({ actorId: ACTOR, tool: PRODUCT_PUBLICATION_TOOL, target: PRODUCT_ID,
      fingerprint: fingerprintConfirmState({ intent: "apply_field_patch_only", draft_id: "draft-a", diff_hash: "e".repeat(64) }) });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "confirm_token_stale" });
    assertNoCommit();
  });

  it.each(["publication_revision", "configuration_revision", "revision"] as const)(
    "rejects changed %s without spending the token or writing a receipt", async (field) => {
      const token = await previewToken();
      state.current.proof[field] = "e".repeat(32);
      await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
        .rejects.toMatchObject({ code: "confirm_token_stale" });
      assertNoCommit();
    },
  );

  it("refuses an altered usable-provider result even if revision fixtures are unchanged", async () => {
    const token = await previewToken();
    state.current.proof.effective.hitpay = false;
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "confirm_token_stale" });
    assertNoCommit();
  });

  it("does not offer a token for an archived or otherwise blocked publication", async () => {
    state.current.proof.blockers = ["archived_or_revision_draft"];
    const preview = await previewProductPublication({ productId: PRODUCT_ID }, ctx);
    expect(preview).toMatchObject({ publishable: false, reasons: ["archived_or_revision_draft"] });
    expect(preview.confirm_token).toBeUndefined();
    assertNoCommit();
  });

  it("uses the explicit inventory policy supplied by the authoritative snapshot", async () => {
    state.current.product.product_variants[0].stock = null;
    await previewToken();
    assertNoCommit();
  });

  it.each([
    ["short description", {description:"A short description."}, "Write a product description of at least 40 characters."],
    ["overlong title", {title:"J".repeat(151)}, "Shorten the title to 150 characters or fewer."],
    ["unverified GTIN", {metadata:{gtin:"not-a-gtin"}}, "GTIN must contain 8-14 digits or be left blank."],
    ["apparel metadata", {metadata:{product_type:"sportswear"}}, "Apparel requires a verified gender value."],
    ["video without poster", {video_url:"https://cdn.example.test/jersey.mp4",video_poster_url:null}, "missing_video_poster"],
    ["nonzero free price", {billing_model:"free",price_cents:12900}, "free_price_not_zero"],
  ])("retains the shared catalog gate for %s across preview and scheduling",async(_case,patch,reason)=>{
    Object.assign(state.current.product,patch);
    const preview=await previewProductPublication({productId:PRODUCT_ID},ctx);
    expect(preview).toMatchObject({publishable:false,reasons:expect.arrayContaining([reason])});
    expect(preview.confirm_token).toBeUndefined();
    await expect(assertDuePublishReady(PRODUCT_ID,ctx)).rejects.toMatchObject({
      code:"PUBLISH_NOT_READY",reasons:expect.arrayContaining([reason]),
    });
    assertNoCommit();
  });

  it("allows legitimate zero-priced free products without a usable paid provider", async () => {
    state.current.product.billing_model = "free";
    state.current.product.price_cents = 0;
    state.current.product.product_variants[0].price_cents = 0;
    state.current.proof.effective = { hitpay: false, whatsapp: false, duitnow: false };
    state.readback.product = { ...state.current.product, status: "published", is_active: true, catalog_visible: true };
    const token = await previewToken();
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .resolves.toMatchObject({ committed_published: true, read_back: "verified" });
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
  });

  it("allows an explicit zero-price external link with its HTTPS destination and no local payment provider",async()=>{
    Object.assign(state.current.product,{product_kind:"external_link",billing_model:"one_time",price_cents:0,
      external_url:"https://partner.example.test/jersey",product_variants:[]});
    state.current.proof.effective={hitpay:false,whatsapp:false,duitnow:false};
    state.readback.product={...state.current.product,status:"published",is_active:true,catalog_visible:true};
    const token=await previewToken();
    const result=await publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx);
    expect(result).toMatchObject({published:true,committed_published:true,read_back:"verified"});
    expect(state.db.rpc).toHaveBeenCalledWith("publish_product_atomic",expect.objectContaining({
      _effective:{hitpay:false,whatsapp:false,duitnow:false},
    }));
  });

  it.each([-1,1.5,NaN,"0",null,undefined])("refuses malformed or negative external-link price %j",async(price)=>{
    Object.assign(state.current.product,{product_kind:"external_link",billing_model:"one_time",price_cents:price,
      external_url:"https://partner.example.test/jersey",product_variants:[]});
    state.current.proof.effective={hitpay:false,whatsapp:false,duitnow:false};
    const preview=await previewProductPublication({productId:PRODUCT_ID},ctx);
    expect(preview.publishable).toBe(false);
    expect(preview.reasons.length).toBeGreaterThan(0);
    expect(preview.confirm_token).toBeUndefined();
    assertNoCommit();
  });
});

describe("Spec 038 atomic receipt and retry contract", () => {
  it("passes exact revisions and actor-bound nonce to SQL, then reports verified publication", async () => {
    const token = await previewToken();
    const result = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    expect(state.db.rpc).toHaveBeenCalledWith("publish_product_atomic", expect.objectContaining({
      _product_id: PRODUCT_ID,
      _actor: ACTOR,
      _product_revision: "a".repeat(32),
      _configuration_revision: "b".repeat(32),
      _publication_revision: "c".repeat(32),
      _confirmation: expect.objectContaining({
        nonce: token.split(".")[1], tool: PRODUCT_PUBLICATION_TOOL,
        fingerprint: token.split(".")[4], expires_at: Number(token.split(".")[2]),
      }),
    }));
    expect(result).toMatchObject({ published: true, committed_published: true,
      changed: true, committed_changed: true, replayed: false, audit_id: AUDIT_ID, read_back: "verified" });
    expect(state.receipts.size).toBe(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
    expect(state.publishedEffect).toHaveBeenCalledWith(PRODUCT_ID, { userId: ACTOR });
  });

  it("reads the committed snapshot before legacy effects can change product metadata",async()=>{
    const token=await previewToken();
    state.publishedEffect.mockImplementationOnce(async()=>{state.readback.publication_revision="e".repeat(32);});
    const result=await publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx);
    expect(result).toMatchObject({read_back:"verified",published:true});
    expect(state.publicationSnapshot.mock.invocationCallOrder[0])
      .toBeLessThan(state.publishedEffect.mock.invocationCallOrder[0]);
  });

  it("reconciles a committed operation from its original receipt with no repeated effects", async () => {
    const token = await previewToken();
    await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    state.publicationState.mockClear();
    const replay = await publishProduct({ productId: PRODUCT_ID, idempotencyKey: token }, ctx);
    expect(replay).toMatchObject({ audit_id: AUDIT_ID, replayed: true, changed: false,
      committed_changed: true, committed_published: true, read_back: "verified" });
    expect(state.publicationState).not.toHaveBeenCalled();
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.receipts.size).toBe(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("reconciles an uncertain transport response after commit without republishing", async () => {
    const token = await previewToken();
    state.db.rpc.mockImplementationOnce(async (_name: string, args: Record<string, any>) => {
      commitReceipt(args);
      return { data: null, error: { message: "transport response lost after transaction commit" } };
    });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "publication_result_unavailable" });
    expect(state.receipts.size).toBe(1);
    const replay = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    expect(replay).toMatchObject({ audit_id: AUDIT_ID, replayed: true, committed_published: true });
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    // Canonical publication events commit in PostgreSQL. This process cannot
    // claim delivery of legacy best-effort effects after the lost response.
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });

  it("expires new work but permits an expired authentic token to reconcile its committed receipt", async () => {
    const committedToken = await previewToken();
    await publishProduct({ productId: PRODUCT_ID, confirmToken: committedToken }, ctx);
    const uncommittedToken = await previewToken();
    vi.setSystemTime(Date.now() + CONFIRM_TOKEN_TTL_MS + 1);
    const prior = await publishProduct({ productId: PRODUCT_ID, confirmToken: committedToken }, ctx);
    expect(prior).toMatchObject({ replayed: true, audit_id: AUDIT_ID });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: uncommittedToken }, ctx))
      .rejects.toMatchObject({ code: "confirm_token_expired" });
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.receipts.size).toBe(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("keeps a no-op receipt distinct from a changed publication and skips effects", async () => {
    state.current.product = { ...state.current.product, status: "published", is_active: true, catalog_visible: true };
    state.changed = false;
    const token = await previewToken();
    const first = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    const replay = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    expect(first).toMatchObject({ changed: false, committed_changed: false, replayed: false, audit_id: AUDIT_ID });
    expect(replay).toMatchObject({ changed: false, committed_changed: false, replayed: true, audit_id: AUDIT_ID });
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.receipts.size).toBe(1);
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });

  it("does not run effects when SQL returns a concurrently committed replay receipt", async () => {
    const token = await previewToken();
    state.db.rpc.mockResolvedValueOnce({ data: { ok: true, audit_id: AUDIT_ID,
      changed: false, committed_changed: true, replayed: true, revision: AFTER_REVISION }, error: null });
    const result = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    expect(result).toMatchObject({ replayed: true, changed: false, committed_changed: true });
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });

  it("refuses an operation receipt whose stored confirmation belongs to another intent", async () => {
    const token = await previewToken();
    await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    const stored = [...state.receipts.values()][0]!;
    stored.omni_product_request.request.confirmation.tool = "store_refund_order";
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "operation_key_conflict" });
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["actor",OTHER_ACTOR],
    ["entity_id",OTHER_PRODUCT_ID],
    ["entity","orders"],
    ["action","store.product_unpublish"],
  ])("refuses a prior receipt with a mismatched %s",async(field,value)=>{
    const token=await previewToken();
    await publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx);
    [...state.receipts.values()][0]![field]=value;
    await expect(publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx))
      .rejects.toMatchObject({code:"operation_key_conflict"});
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("rejects an incomplete persisted receipt instead of presenting audit success",async()=>{
    const token=await previewToken();
    await publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx);
    delete [...state.receipts.values()][0]!.omni_product_request.after_revision;
    await expect(publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx))
      .rejects.toMatchObject({code:"publication_receipt_invalid"});
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("rechecks current permission before executing or disclosing an existing receipt", async () => {
    const token = await previewToken();
    await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    state.allowed = false;
    state.db.from.mockClear();
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "STAFF_REQUIRED" });
    expect(state.db.from).not.toHaveBeenCalled();
    expect(state.db.rpc).toHaveBeenCalledTimes(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("preserves a SQL permission-revocation refusal after the application precheck", async () => {
    const token = await previewToken();
    state.db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "PRODUCT_STAFF_REQUIRED" } });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "STAFF_REQUIRED" });
    expect(state.receipts.size).toBe(0);
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });
});

describe("Spec 038 publication failures and readback", () => {
  it("fails closed if prior-receipt lookup is unavailable before attempting new work",async()=>{
    const token=await previewToken();
    const query:any={};
    query.select=()=>query;query.eq=()=>query;
    query.maybeSingle=async()=>({data:null,error:{message:"audit read unavailable"}});
    state.db.from.mockReturnValueOnce(query);
    await expect(publishProduct({productId:PRODUCT_ID,confirmToken:token},ctx))
      .rejects.toMatchObject({code:"publication_receipt_unavailable"});
    assertNoCommit();
  });
  it.each(["true", "false", 1, {}])("rejects a malformed truthy RPC success value: %j", async (ok) => {
    const token = await previewToken();
    state.db.rpc.mockResolvedValueOnce({ data: { ok, audit_id: AUDIT_ID, replayed: false,
      changed: true, committed_changed: true, revision: AFTER_REVISION }, error: null });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "publication_result_invalid" });
    expect(state.receipts.size).toBe(0);
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });

  it("refuses an incomplete success receipt instead of fabricating audit evidence", async () => {
    const token = await previewToken();
    state.db.rpc.mockResolvedValueOnce({ data: { ok: true, changed: true }, error: null });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "publication_result_invalid" });
    expect(state.receipts.size).toBe(0);
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });

  it("retains a stale-state SQL refusal without creating a receipt or running effects", async () => {
    const token = await previewToken();
    state.db.rpc.mockResolvedValueOnce({ data: { ok: false, reasons: ["publication_preview_stale"] }, error: null });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "PUBLISH_NOT_READY", reasons: ["publication_preview_stale"] });
    expect(state.receipts.size).toBe(0);
    expect(state.publishedEffect).not.toHaveBeenCalled();
  });

  it("can retry the same token after a rolled-back lock refusal", async () => {
    const token = await previewToken();
    state.db.rpc.mockResolvedValueOnce({ data: null, error: { code: "55P03", message: "lock unavailable" } });
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "publication_busy" });
    expect(state.receipts.size).toBe(0);
    expect(state.publishedEffect).not.toHaveBeenCalled();
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .resolves.toMatchObject({ audit_id: AUDIT_ID, replayed: false });
    expect(state.db.rpc).toHaveBeenCalledTimes(2);
    expect(state.receipts.size).toBe(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("reports a superseded current product separately from the committed publication", async () => {
    const token = await previewToken();
    state.readback = { product: product(), publication_revision: "e".repeat(32) };
    const result = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    expect(result).toMatchObject({ committed_published: true, published: false,
      read_back: "superseded", audit_id: AUDIT_ID, status: "draft" });
  });

  it("retains the durable receipt when current readback is unavailable", async () => {
    const token = await previewToken();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    state.publicationSnapshot.mockRejectedValueOnce(new Error("read connection unavailable"));
    const result = await publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx);
    expect(result).toMatchObject({ committed_published: true, published: null,
      read_back: "unavailable", audit_id: AUDIT_ID, audit_failed: false });
    expect(state.receipts.size).toBe(1);
    expect(state.publishedEffect).toHaveBeenCalledTimes(1);
  });

  it("fails closed before SQL when the consistent publication snapshot is unavailable", async () => {
    const token = await previewToken();
    state.publicationState.mockRejectedValueOnce(new Error("snapshot connection unavailable"));
    await expect(publishProduct({ productId: PRODUCT_ID, confirmToken: token }, ctx))
      .rejects.toMatchObject({ code: "PUBLISH_NOT_READY", reasons: ["publication_state_unavailable"] });
    assertNoCommit();
  });
});
