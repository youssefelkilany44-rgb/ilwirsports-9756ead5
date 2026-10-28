/**
 * 025 / S003 — a bulk product update must be bound to the plan the owner previewed.
 *
 * Owner decision 2026-10-29: YES. Between the preview and the apply, another staff
 * member (or the owner in a second tab) can change a price. Today the apply is a
 * boolean `confirm=true`, so that change is silently overwritten. The preview now
 * returns a `plan_hash` and the apply must present the same one; anything else is
 * refused as `stale_preview` and nothing is written.
 *
 * Refused rows (catalog truth, compare-at below price) are still SKIPPED, not failed:
 * a single bad product must not block the other 49.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  products: [] as Row[],
  audits: [] as Row[],
  writes: [] as string[],
}));

const authority = vi.hoisted(() => ({
  // Applies the patch to the fake rows so a retry sees the real post-apply state.
  updateProductDraft: vi.fn(async (patch: Row) => {
    const row = db.products.find((r) => r.id === patch.id);
    if (row) Object.assign(row, patch);
    return {};
  }),
  publishProduct: vi.fn(async ({ productId }: { productId: string }) => {
    const row = db.products.find((r) => r.id === productId);
    if (row) row.is_active = true;
    return {};
  }),
  unpublishProduct: vi.fn(async ({ productId }: { productId: string }) => {
    const row = db.products.find((r) => r.id === productId);
    if (row) row.is_active = false;
    return {};
  }),
}));

function productsQuery() {
  const filters: Array<(r: Row) => boolean> = [];
  const q: any = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
    then: (res: any, rej: any) =>
      Promise.resolve({
        data: db.products.filter((r) => filters.every((f) => f(r))),
        error: null,
      }).then(res, rej),
  };
  return q;
}

const sb = {
  from: (table: string) => {
    if (table === "products") return productsQuery();
    if (table === "store_audit_log") {
      return {
        insert: async (row: Row) => {
          db.audits.push(row);
          db.writes.push("audit");
          return { data: null, error: null };
        },
      };
    }
    throw new Error(`unexpected table ${table}`);
  },
};

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, message, code }),
  jsonResult: (data: unknown) => ({ data }),
  supabaseForUser: () => sb,
  supabaseServiceRole: () => sb,
}));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
}));
vi.mock("@/lib/store/product-authority.server", () => authority);

const { storeBulkUpdateProducts } = await import("@/lib/store-order-ops.server");

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const ctx = { isAuthenticated: () => true, getUserId: () => "staff-1", getToken: () => "t" } as any;

function seed() {
  db.products = [
    {
      id: A,
      title: "Home Kit",
      price_cents: 8900,
      compare_at_price_cents: null,
      is_active: false,
      status: "draft",
      metadata: { seo_keywords: ["jersey"] },
    },
    {
      id: B,
      title: "Away Kit",
      price_cents: 8900,
      compare_at_price_cents: null,
      is_active: false,
      status: "draft",
      metadata: {},
    },
  ];
}

async function preview(set: Record<string, unknown>, ids: string[] = [A, B]) {
  const r = await storeBulkUpdateProducts(ctx, { product_ids: ids, set });
  if (!r.ok) throw new Error(`preview failed: ${r.code} ${r.message}`);
  return r.data as any;
}

beforeEach(() => {
  seed();
  db.audits = [];
  db.writes = [];
  vi.clearAllMocks();
});

describe("S003 — bulk update is bound to the previewed plan", () => {
  it("preview returns a plan_hash and writes nothing", async () => {
    const plan = await preview({ price_cents: 9900 });
    expect(plan.confirmation_required).toBe(true);
    expect(typeof plan.plan_hash).toBe("string");
    expect(plan.plan_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(authority.updateProductDraft).not.toHaveBeenCalled();
    expect(db.audits).toEqual([]);
  });

  it("dry_run and the confirmation preview agree on the same hash", async () => {
    const dry = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 9900 },
      dry_run: true,
    });
    const shown = await preview({ price_cents: 9900 });
    expect(dry.ok).toBe(true);
    expect((dry as any).data.plan_hash).toBe(shown.plan_hash);
  });

  it("refuses a confirm with no plan_hash and writes nothing", async () => {
    const r = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 9900 },
      confirm: true,
    });
    expect(r.ok).toBe(false);
    expect((r as any).code).toBe("stale_preview");
    expect(authority.updateProductDraft).not.toHaveBeenCalled();
    expect(db.audits).toEqual([]);
  });

  it("refuses a plan_hash that does not match the current state", async () => {
    const plan = await preview({ price_cents: 9900 });
    // Another tab changes a price between preview and apply.
    db.products[0].price_cents = 7900;

    const r = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 9900 },
      confirm: true,
      plan_hash: plan.plan_hash,
    });
    expect(r.ok).toBe(false);
    expect((r as any).code).toBe("stale_preview");
    expect(authority.updateProductDraft).not.toHaveBeenCalled();
    expect(db.audits).toEqual([]);
    // The other tab's price survives.
    expect(db.products[0].price_cents).toBe(7900);
  });

  it("applies when the plan is unchanged", async () => {
    const plan = await preview({ price_cents: 9900 });
    const r = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 9900 },
      confirm: true,
      plan_hash: plan.plan_hash,
    });
    expect(r.ok).toBe(true);
    expect((r as any).data.applied).toBe(2);
    expect(authority.updateProductDraft).toHaveBeenCalledTimes(2);
    expect(db.products.map((p) => p.price_cents)).toEqual([9900, 9900]);
  });

  it("a retry after a successful apply says already applied instead of re-writing", async () => {
    const plan = await preview({ price_cents: 9900 });
    await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 9900 },
      confirm: true,
      plan_hash: plan.plan_hash,
    });
    authority.updateProductDraft.mockClear();

    // The caller retries because the first response was lost. The rows already hold
    // the intended values, so this is a replay, not a stale plan.
    const again = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 9900 },
      confirm: true,
      plan_hash: plan.plan_hash,
    });
    expect(again.ok).toBe(true);
    expect((again as any).data.already_applied).toBe(true);
    expect((again as any).data.applied).toBe(0);
    expect(authority.updateProductDraft).not.toHaveBeenCalled();
  });

  it("still skips a refused row instead of failing the batch", async () => {
    const GHOST = "cccccccc-cccc-4ccc-8ccc-ccccccccccc9";
    const plan = await preview({ price_cents: 9900 }, [A, GHOST, B]);
    expect(plan.plan.find((p: any) => p.product_id === GHOST).will_apply).toBe(false);
    expect(plan.plan.find((p: any) => p.product_id === A).will_apply).toBe(true);

    const r = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, GHOST, B],
      set: { price_cents: 9900 },
      confirm: true,
      plan_hash: plan.plan_hash,
    });
    expect(r.ok).toBe(true);
    const results = (r as any).data.results as Array<{ product_id: string; applied: boolean }>;
    expect(results.find((x) => x.product_id === GHOST)?.applied).toBe(false);
    expect(results.find((x) => x.product_id === A)?.applied).toBe(true);
    expect(results.find((x) => x.product_id === B)?.applied).toBe(true);
  });

  it("binds the set itself: the same products with a different price is stale", async () => {
    const plan = await preview({ price_cents: 9900 });
    const r = await storeBulkUpdateProducts(ctx, {
      product_ids: [A, B],
      set: { price_cents: 500 },
      confirm: true,
      plan_hash: plan.plan_hash,
    });
    expect(r.ok).toBe(false);
    expect((r as any).code).toBe("stale_preview");
    expect(authority.updateProductDraft).not.toHaveBeenCalled();
  });
});
