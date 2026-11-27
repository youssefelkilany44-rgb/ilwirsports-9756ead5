/**
 * Spec 015 T043 / FR-B03+FR-B04 — Ask ILWIR staff store actions.
 *
 * The registry stays client-bundle safe (no static Supabase imports; the
 * authority is dynamically imported inside execute). Tests run actions
 * through runAskAction with a stub caller context:
 * - non-staff never sees store actions in listings, and execute refuses
 *   them even with confirm=true;
 * - ambiguity returns exactly one clarifying question — missing price is
 *   asked for, never guessed;
 * - an unconfirmed or boolean-only publication request returns the shared
 *   persisted-state preview; publication echoes its exact token separately;
 * - publish refusals carry every readiness reason.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  ASK_ACTIONS,
  listActions,
  runAskAction,
  type ActionContext,
} from "@/lib/ask-ilwir/registry.server";

vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: vi.fn(),
  updateProductDraft: vi.fn(),
  setVariants: vi.fn(),
  previewProductPublication: vi.fn(),
  publishProduct: vi.fn(),
}));

import {
  createProductDraft,
  updateProductDraft,
  setVariants,
  previewProductPublication,
  publishProduct,
} from "@/lib/store/product-authority.server";

const mockedCreate = vi.mocked(createProductDraft);
const mockedUpdate = vi.mocked(updateProductDraft);
const mockedSetVariants = vi.mocked(setVariants);
const mockedPreview = vi.mocked(previewProductPublication);
const mockedPublish = vi.mocked(publishProduct);

const { tables, chainOf } = vi.hoisted(() => {
  const tables: Record<string, { data?: unknown; error?: unknown }> = {};
  const chainOf = (result: { data?: unknown; error?: unknown }): any => {
    const c: any = {};
    for (const m of ["select", "eq", "maybeSingle", "single", "limit", "order", "neq"]) {
      c[m] =
        m === "maybeSingle" || m === "single"
          ? () => Promise.resolve(result)
          : () => c;
    }
    // Like the real client, the builder is thenable: awaiting it executes.
    c.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return c;
  };
  return { tables, chainOf };
});

// Catalogue reads after requireStoreStaff use the service client (registry.ts), not the caller's
// credential (migration 20260907040000 revokes the raw tables from authenticated). Same fixtures.
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => chainOf(tables[table] ?? { data: null, error: null }),
  },
}));

function stubSupabase(roles: Record<string, boolean>) {
  return {
    from: (table: string) => chainOf(tables[table] ?? { data: null, error: null }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "has_role") return { data: !!roles[args._role as string], error: null };
      return { data: null, error: { message: "unknown rpc" } };
    },
  };
}

const ctxFor = (roles: Record<string, boolean>, userId: string | null = "staff-uid"): ActionContext =>
  ({
    supabase: stubSupabase(roles) as never,
    userId,
    appOrigin: "https://ilwirsports.app",
  }) as ActionContext;

const STAFF = { admin: true, super_admin: false, store_manager: false };
const NOBODY = { admin: false, super_admin: false, store_manager: false };
const PRODUCT = { id: "11111111-2222-4333-8444-555555555555", title: "Tee" };
// Opaque adapter fixture; the authority suite validates the real signature/binding.
const PUBLICATION_TOKEN = "opaque-signed-publication-preview-token";
const AUDIT_ID = "99999999-9999-4999-8999-999999999999";
const RECEIPT = {
  id: PRODUCT.id, published: true, committed_published: true,
  changed: true, committed_changed: true, replayed: false,
  audit_id: AUDIT_ID, audit_failed: false, read_back: "verified",
};

function publicationPreview() {
  return {
    product_id: PRODUCT.id, title: PRODUCT.title, publishable: true, reasons: [] as string[],
    publication_revision: "a".repeat(32), configuration_revision: "b".repeat(32),
    effective_payment_rails: { hitpay: true, whatsapp: false, duitnow: false },
    payment_rail_diagnostics: [], confirm_token: PUBLICATION_TOKEN,
    next_action: "Approve this exact publication before confirming.",
  };
}

async function requestPublicationApproval(ctx: ActionContext, input: Record<string, unknown> = { product_id: PRODUCT.id }) {
  const result = await runAskAction("store_publish_product", input, ctx);
  expect(result).toMatchObject({
    ok: false, code: "confirmation_required",
    data: { product_id: PRODUCT.id, confirm_token: PUBLICATION_TOKEN,
      confirmation_input: { product_id: PRODUCT.id, confirm: true, confirm_token: PUBLICATION_TOKEN } },
  });
  expect(mockedPublish).not.toHaveBeenCalled();
  return (result.data as { confirmation_input: { product_id: string; confirm: true; confirm_token: string } }).confirmation_input;
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  tables["products"] = { data: PRODUCT, error: null };
  tables["product_variants"] = {
    data: [{ id: "v1", size: "M", color: "black", stock: 5, price_cents: 1000 }],
    error: null,
  };
  mockedCreate.mockResolvedValue({ id: PRODUCT.id } as never);
  mockedUpdate.mockResolvedValue({ id: PRODUCT.id } as never);
  mockedSetVariants.mockResolvedValue([] as never);
  mockedPreview.mockReset().mockResolvedValue(publicationPreview() as never);
  mockedPublish.mockReset().mockResolvedValue({ ...RECEIPT } as never);
});

describe("T043 staff actions are hidden from non-staff", () => {
  it("lists store actions only when staff are included", () => {
    const ids = listActions().map((a) => a.id);
    expect(ids).not.toContain("store_draft_product");
    expect(ids).not.toContain("store_update_price_stock");
    expect(ids).not.toContain("store_publish_product");
    const staffIds = listActions(true).map((a) => a.id);
    expect(staffIds).toContain("store_draft_product");
    expect(staffIds).toContain("store_update_price_stock");
    expect(staffIds).toContain("store_publish_product");
  });

  it("registers exactly the three specified actions", () => {
    expect(Object.keys(ASK_ACTIONS)).toContain("store_draft_product");
    expect(Object.keys(ASK_ACTIONS)).toContain("store_update_price_stock");
    expect(Object.keys(ASK_ACTIONS)).toContain("store_publish_product");
    for (const id of ["store_draft_product", "store_update_price_stock", "store_publish_product"]) {
      const action = ASK_ACTIONS[id as keyof typeof ASK_ACTIONS];
      expect(action.staffOnly).toBe(true);
      expect(action.requiresConfirmation).toBe(true);
    }
  });

  it.each([undefined, PUBLICATION_TOKEN])("refuses non-staff confirmation with token=%s", async (token) => {
    const res = await runAskAction(
      "store_publish_product",
      { product_id: PRODUCT.id, confirm: true, ...(token ? { confirm_token: token } : {}) },
      ctxFor(NOBODY),
    );
    expect(res.ok).toBe(false);
    expect(res.code).toBe("forbidden");
    expect(mockedPublish).not.toHaveBeenCalled();
    expect(mockedPreview).not.toHaveBeenCalled();
  });

  it("refuses unauthenticated callers", async () => {
    const res = await runAskAction(
      "store_draft_product",
      { title: "Tee", slug: "tee", confirm: true },
      ctxFor(NOBODY, null),
    );
    expect(res.code).toBe("unauthenticated");
    expect(mockedCreate).not.toHaveBeenCalled();
  });
});

describe("T043 ambiguity asks one question — never guesses", () => {
  it("draft without title/slug asks once for both", async () => {
    const res = await runAskAction("store_draft_product", { confirm: true }, ctxFor(STAFF));
    expect(res.ok).toBe(false);
    expect(res.code).toBe("needs_clarification");
    expect(res.message).toContain("title");
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it("price/stock update without either value asks instead of guessing", async () => {
    const res = await runAskAction(
      "store_update_price_stock",
      { product_id: PRODUCT.id, confirm: true },
      ctxFor(STAFF),
    );
    expect(res.code).toBe("needs_clarification");
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedSetVariants).not.toHaveBeenCalled();
  });

  it("stock on a multi-variant product without a variant asks which one", async () => {
    tables["product_variants"] = {
      data: [
        { id: "v1", size: "S", color: "black", stock: 5, price_cents: 1000 },
        { id: "v2", size: "M", color: "black", stock: 5, price_cents: 1000 },
      ],
      error: null,
    };
    const res = await runAskAction(
      "store_update_price_stock",
      { product_id: PRODUCT.id, stock: 9, confirm: true },
      ctxFor(STAFF),
    );
    expect(res.code).toBe("needs_clarification");
    expect(res.message).toContain("Which one");
    expect(mockedSetVariants).not.toHaveBeenCalled();
  });

  it("publish without an identifier asks which product", async () => {
    const res = await runAskAction("store_publish_product", { confirm: true }, ctxFor(STAFF));
    expect(res.code).toBe("needs_clarification");
    expect(mockedPublish).not.toHaveBeenCalled();
  });
});

describe("T043 confirmed staff calls reach the same authority", () => {
  it("drafts with the given fields (price omitted stays omitted)", async () => {
    const res = await runAskAction(
      "store_draft_product",
      { title: "Tee", slug: "tee", confirm: true },
      ctxFor(STAFF),
    );
    expect(res.ok).toBe(true);
    expect(mockedCreate).toHaveBeenCalledWith(
      { title: "Tee", slug: "tee" },
      expect.objectContaining({ userId: "staff-uid" }),
    );
    expect(res.deep_link).toContain("/admin/store/products");
    expect(mockedPreview).not.toHaveBeenCalled();
    expect(mockedPublish).not.toHaveBeenCalled();
  });

  it("updates price and single-variant stock through the authority", async () => {
    const res = await runAskAction(
      "store_update_price_stock",
      { product_id: PRODUCT.id, price_cents: 1200, stock: 9, confirm: true },
      ctxFor(STAFF),
    );
    expect(res.ok).toBe(true);
    expect(mockedUpdate).toHaveBeenCalledWith(
      { id: PRODUCT.id, price_cents: 1200 },
      expect.objectContaining({ userId: "staff-uid" }),
    );
    expect(mockedSetVariants).toHaveBeenCalledWith(
      expect.objectContaining({ productId: PRODUCT.id }),
      expect.objectContaining({ userId: "staff-uid" }),
    );
    const rows = (mockedSetVariants.mock.calls[0] as any[])[0].variants;
    expect(rows.find((r: any) => r.id === "v1").stock).toBe(9);
  });

  it("publishes only after a shared preview and forwards its exact token and resolved product", async () => {
    const ctx = ctxFor(STAFF);
    const confirmation = await requestPublicationApproval(ctx, { slug: "tee" });
    expect(mockedPreview).toHaveBeenCalledWith(
      { productId: PRODUCT.id }, expect.objectContaining({ userId: "staff-uid", supabase: ctx.supabase }),
    );
    const ok = await runAskAction("store_publish_product", confirmation, ctx);
    expect(ok.ok).toBe(true);
    expect(ok.code).toBe("published");
    expect(mockedPublish).toHaveBeenCalledTimes(1);
    expect(mockedPublish).toHaveBeenCalledWith(
      { productId: PRODUCT.id, confirmToken: PUBLICATION_TOKEN },
      expect.objectContaining({ userId: "staff-uid", supabase: ctx.supabase }),
    );
    expect(ok.data).toMatchObject({
      product_id: PRODUCT.id, published: true, committed_published: true,
      changed: true, committed_changed: true, replayed: false, audit_id: AUDIT_ID, read_back: "verified",
    });
    expect(mockedPreview).toHaveBeenCalledTimes(1);
    expect(ok.deep_link).toContain("/admin/store/products");
  });

  it("surfaces every readiness reason when the saved state becomes unready before confirmation", async () => {
    const ctx = ctxFor(STAFF);
    const confirmation = await requestPublicationApproval(ctx);
    mockedPublish.mockRejectedValueOnce(
      Object.assign(new Error("Can't publish product: missing_price, missing_image"), {
        reasons: ["missing_price", "missing_image"],
      }),
    );
    const refused = await runAskAction(
      "store_publish_product",
      confirmation,
      ctx,
    );
    expect(refused.ok).toBe(false);
    expect(refused.code).toBe("PUBLISH_NOT_READY");
    expect(refused.message).toContain("missing_price");
    expect(refused.message).toContain("missing_image");
    expect(refused.data).toMatchObject({ reasons: ["missing_price", "missing_image"] });
    expect(mockedPublish).toHaveBeenCalledWith(
      { productId: PRODUCT.id, confirmToken: PUBLICATION_TOKEN }, expect.objectContaining({ userId: "staff-uid" }),
    );
    expect(mockedCreate).not.toHaveBeenCalled();
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedSetVariants).not.toHaveBeenCalled();
  });

  it("unconfirmed calls return the central preview, never a mutation", async () => {
    const res = await runAskAction(
      "store_publish_product",
      { product_id: PRODUCT.id },
      ctxFor(STAFF),
    );
    expect(res.ok).toBe(false);
    expect(res.code).toBe("confirmation_required");
    expect(res.preview?.will_happen.length).toBeGreaterThan(0);
    expect(mockedPreview).toHaveBeenCalledWith({ productId: PRODUCT.id }, expect.objectContaining({ userId: "staff-uid" }));
    expect(res.data).toMatchObject({
      product_id: PRODUCT.id, publishable: true, confirm_token: PUBLICATION_TOKEN,
      effective_payment_rails: { hitpay: true, whatsapp: false, duitnow: false },
    });
    expect(mockedPublish).not.toHaveBeenCalled();
  });

  it("confirm=true alone requests a preview instead of treating the boolean as publication approval", async () => {
    const confirmation = await requestPublicationApproval(ctxFor(STAFF), { product_id: PRODUCT.id, confirm: true });
    expect(confirmation.confirm_token).toBe(PUBLICATION_TOKEN);
    expect(mockedPreview).toHaveBeenCalledTimes(1);
    expect(mockedPublish).not.toHaveBeenCalled();
  });

  it("a supplied token still requires an affirmative confirm flag", async () => {
    const result = await runAskAction("store_publish_product", {
      product_id: PRODUCT.id, confirm: false, confirm_token: PUBLICATION_TOKEN,
    }, ctxFor(STAFF));
    expect(result.code).toBe("confirmation_required");
    expect(mockedPreview).toHaveBeenCalledTimes(1);
    expect(mockedPublish).not.toHaveBeenCalled();
  });

  it("returns all preview blockers without inventing confirmation input", async () => {
    mockedPreview.mockResolvedValueOnce({
      ...publicationPreview(), publishable: false,
      reasons: ["missing_price", "missing_image"], confirm_token: undefined,
    } as never);
    const result = await runAskAction("store_publish_product", { product_id: PRODUCT.id }, ctxFor(STAFF));
    expect(result.ok).toBe(false);
    expect(result.code).toBe("PUBLISH_NOT_READY");
    expect(result.message).toContain("missing_price");
    expect(result.message).toContain("missing_image");
    expect(result.data).toMatchObject({
      publishable: false, reasons: ["missing_price", "missing_image"], confirmation_input: null,
    });
    expect(mockedPublish).not.toHaveBeenCalled();
  });

  it.each([
    { read_back: "unavailable", published: null },
    { read_back: "superseded", published: true },
  ])("reports the committed receipt without claiming verified publication when read-back is $read_back", async ({ read_back, published }) => {
    mockedPublish.mockResolvedValueOnce({ ...RECEIPT, read_back, published, replayed: true, changed: false } as never);
    const ctx = ctxFor(STAFF);
    const confirmation = await requestPublicationApproval(ctx);
    const result = await runAskAction("store_publish_product", confirmation, ctx);
    expect(result.ok).toBe(true);
    expect(result.code).toBe(`publication_committed_readback_${read_back}`);
    expect(result.code).not.toBe("published");
    expect(result.data).toMatchObject({
      product_id: PRODUCT.id, published, committed_published: true,
      read_back, audit_id: AUDIT_ID, replayed: true, changed: false, committed_changed: true,
    });
    expect(mockedPublish).toHaveBeenCalledWith(
      { productId: PRODUCT.id, confirmToken: PUBLICATION_TOKEN }, expect.objectContaining({ userId: "staff-uid" }),
    );
    expect(mockedPreview).toHaveBeenCalledTimes(1);
  });
});
