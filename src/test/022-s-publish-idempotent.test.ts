/**
 * 022 / lane S / T011 — PD D3-F1.
 *
 * `publishProduct` had no operation identity. Replaying the same publish (a
 * retried MCP call, a double click, a retry after a timeout) wrote a second
 * `store.product_publish` row and re-ran the side effects: the article template,
 * the SEO submission and the one-time launch announcement. The audit trail then
 * said the product was published twice.
 *
 * The contract is one `store_audit_log` row per idempotency key, and a replay
 * returns the current product without touching anything. The dedupe must be the
 * unique index (`store_audit_log_idem_uq`), not a read-then-write check.
 */
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  published: vi.fn(),
  unpublished: vi.fn(),
  audits: [] as any[],
  existingKey: null as string | null,
  priorRow: null as any,
  queriedKey: null as string | null,
  productReads: 0,
}));

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: state }));
vi.mock("@/lib/staff-guard.server", () => ({
  STORE_WRITE_ROLES: ["admin", "store_manager"],
  assertStaff: vi.fn(async () => ({ roles: ["admin"] })),
  StaffAccessError: class StaffAccessError extends Error {},
}));
vi.mock("@/lib/store/publish-effects.server", () => ({
  onProductPublished: state.published,
  onProductUnpublished: state.unpublished,
}));

const PRODUCT = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Home Kit 2026",
  slug: "home-kit-2026",
  description: "The 2026 home shirt.",
  product_kind: "physical",
  billing_model: "one_time",
  price_cents: 19900,
  inventory_policy: "track",
  status: "draft",
  is_active: false,
  catalog_visible: false,
  product_images: [{ url: "https://cdn.example.test/kit.jpg", alt: "Home kit" }],
  product_variants: [{ size: "M", color: "Red", stock: 4, price_cents: 19900 }],
};

function install() {
  state.from.mockImplementation((table: string) => {
    const query: any = { then: (resolve: any) => Promise.resolve(result()).then(resolve) };
    const result = () => {
      if (table === "products") {
        state.productReads += 1;
        // 1st read = readiness (joined shape), later reads = the saved row.
        return { data: state.productReads === 1 ? PRODUCT : { ...PRODUCT, status: "active", is_active: true, catalog_visible: true }, error: null };
      }
      if (table === "store_audit_log") {
        // Key-aware: only the operation whose key is already stored is a replay.
        const hit = state.existingKey && state.queriedKey === state.existingKey ? state.priorRow ?? { id: "audit-1" } : null;
        return { data: hit, error: null };
      }
      return { data: null, error: null };
    };
    for (const name of ["select", "in", "limit", "order"]) query[name] = () => query;
    query.eq = (column: string, value: any) => {
      if (column === "idempotency_key") state.queriedKey = value;
      return query;
    };
    query.maybeSingle = async () => result();
    query.single = async () => result();
    query.insert = (payload: any) => {
      state.audits.push(payload);
      state.existingKey = payload?.idempotency_key ?? state.existingKey;
      return query;
    };
    return query;
  });
  state.rpc.mockResolvedValue({ data: { ok: true }, error: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.audits = [];
  state.existingKey = null;
  state.priorRow = null;
  state.queriedKey = null;
  state.productReads = 0;
  state.published.mockResolvedValue(undefined);
  install();
});

it("writes exactly one audit row and runs the effects once for one publish", async () => {
  const { publishProduct } = await import("@/lib/store/product-authority.server");
  await publishProduct({ productId: PRODUCT.id, idempotencyKey: "req-abc" }, { userId: "admin-1", supabase: state as never });

  const auditRows = state.audits.filter((row) => row.action === "store.product_publish");
  expect(auditRows).toHaveLength(1);
  expect(auditRows[0].idempotency_key).toEqual(expect.any(String));
  expect(state.published).toHaveBeenCalledTimes(1);
});

it("treats a replayed publish as a no-op: no second audit row, no second effect run", async () => {
  const { publishProduct } = await import("@/lib/store/product-authority.server");
  await publishProduct({ productId: PRODUCT.id, idempotencyKey: "req-abc" }, { userId: "admin-1", supabase: state as never });
  const firstKey = state.audits.find((row) => row.action === "store.product_publish")?.idempotency_key;
  expect(firstKey).toBeTruthy();

  // The unique index already holds this key: the replay must not write again.
  const stored = state.audits.find((row) => row.action === "store.product_publish");
  state.priorRow = { id: "audit-1", actor: stored.actor, action: stored.action, entity_id: stored.entity_id };
  state.existingKey = firstKey!;
  state.published.mockClear();
  const replay = await publishProduct({ productId: PRODUCT.id, idempotencyKey: "req-abc" }, { userId: "admin-1", supabase: state as never });

  expect(replay).toMatchObject({ id: PRODUCT.id });
  expect(state.audits.filter((row) => row.action === "store.product_publish")).toHaveLength(1);
  expect(state.published).not.toHaveBeenCalled();
});

it("without a caller key, publish → unpublish → publish publishes again (no early return on a prior audit row)", async () => {
  const { publishProduct, unpublishProduct } = await import("@/lib/store/product-authority.server");
  const ctx = { userId: "admin-1", supabase: state as never };
  await publishProduct({ productId: PRODUCT.id }, ctx);
  // The stored audit row is what the old code matched on: same actor, action and product.
  state.priorRow = { id: "audit-1", actor: "admin-1", action: "store.product_publish", entity_id: PRODUCT.id };
  state.existingKey = state.audits.find((row) => row.action === "store.product_publish")?.idempotency_key ?? state.existingKey;
  await unpublishProduct({ productId: PRODUCT.id }, ctx);
  state.productReads = 0; // readiness reads the draft shape again
  await publishProduct({ productId: PRODUCT.id }, ctx);

  // Negative control: the old code derived a key from the starting state, found the first
  // publish's audit row, and returned early, so the RPC ran once instead of twice.
  const publishRpcCalls = state.rpc.mock.calls.filter(([name]) => name === "publish_product_atomic");
  expect(publishRpcCalls).toHaveLength(2);
  expect(state.published).toHaveBeenCalledTimes(2);
  expect(state.audits.filter((row) => row.action === "store.product_publish")).toHaveLength(2);
});

it("keys the operation by product and request, so a different request is a new publish", async () => {
  const { publishProduct } = await import("@/lib/store/product-authority.server");
  await publishProduct({ productId: PRODUCT.id, idempotencyKey: "req-abc" }, { userId: "admin-1", supabase: state as never });
  const firstKey = state.audits.find((row) => row.action === "store.product_publish")?.idempotency_key;

  state.productReads = 1; // readiness again, and the key does not exist yet
  state.existingKey = null;
  state.priorRow = null;
  await publishProduct({ productId: PRODUCT.id, idempotencyKey: "req-xyz" }, { userId: "admin-1", supabase: state as never });
  const keys = state.audits.filter((row) => row.action === "store.product_publish").map((row) => row.idempotency_key);
  expect(keys).toHaveLength(2);
  expect(new Set(keys).size).toBe(2);
  expect(keys[1]).not.toBe(firstKey);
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
