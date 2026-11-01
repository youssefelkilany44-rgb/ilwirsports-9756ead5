// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";

type Product = Record<string, unknown> & {
  id: string; status: string; is_active: boolean; archived_at: string | null;
  draft_of: string | null; publish_at: string | null; catalog_visible: boolean; product_kind: string;
};
type DbError = { code?: string; message: string };
const h = vi.hoisted(() => ({
  roles: {} as Record<string, string[]>,
  roleError: null as DbError | null,
  products: [] as Product[],
  parcels: [] as Array<Record<string, unknown>>,
  parcelError: null as DbError | null,
  parcelThrows: false,
  nullParcels: false,
  callerAllowed: false,
  productError: null as DbError | null,
  calls: [] as Array<{ source: string; table: string; op: string; args: unknown[] }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/store/marketplace-template.server", () => ({ loadMarketplaceTemplateBytes: () => null }));

function client(source: "service" | "caller") {
  return {
    from(table: string) {
      let columns = "";
      const filters: Array<(row: Product) => boolean> = [];
      let roleUser = "";
      let productIds: string[] | null = null;
      const log = (op: string, ...args: unknown[]) => h.calls.push({ source, table, op, args });
      const execute = async () => {
        log("execute");
        if (table === "user_roles") return { data: (h.roles[roleUser] ?? []).map((role) => ({ role })), error: h.roleError };
        if (table === "products") {
          if (source === "caller" && !h.callerAllowed) return { data: null, error: { code: "42501", message: "permission denied for column metadata" } };
          if (h.productError) return { data: null, error: h.productError };
          return { data: h.products.filter((row) => filters.every((f) => f(row))), error: null };
        }
        if (table === "product_parcels") {
          if (h.parcelThrows) throw new Error("network unavailable");
          if (h.parcelError) return { data: null, error: h.parcelError };
          return { data: h.nullParcels ? null : h.parcels.filter((row) => productIds?.includes(String(row.product_id))), error: null };
        }
        throw new Error(`Unexpected table ${table}`);
      };
      const query = {
        select(value: string) { columns = value; log("select", value); return this; },
        eq(key: string, value: unknown) {
          log("eq", key, value);
          if (table === "user_roles" && key === "user_id") roleUser = String(value);
          else filters.push((row) => row[key] === value);
          return this;
        },
        is(key: string, value: null) { log("is", key, value); filters.push((row) => row[key] == null); return this; },
        in(key: string, value: string[]) {
          log("in", key, value);
          if (table === "product_parcels") productIds = value;
          else filters.push((row) => value.includes(String(row[key])));
          return this;
        },
        or(value: string) {
          log("or", value);
          if (value.startsWith("publish_at.is.null,publish_at.lte.")) {
            const now = Date.parse(value.slice("publish_at.is.null,publish_at.lte.".length));
            filters.push((row) => row.publish_at == null || Date.parse(row.publish_at) <= now);
          } else if (value === "catalog_visible.eq.true,product_kind.eq.power_up") {
            filters.push((row) => row.catalog_visible === true || row.product_kind === "power_up");
          } else throw new Error(`Unexpected filter ${value}`);
          return this;
        },
        order(key: string) { log("order", key, columns); return execute(); },
        then<TResult1 = unknown, TResult2 = never>(resolve?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null, reject?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null) {
          return execute().then(resolve, reject);
        },
      };
      return query;
    },
  };
}

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: client("service") }));
import { exportStoreParcels } from "@/lib/store/parcel-export.functions";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const admin = id(1), manager = id(2), superAdmin = id(3), stranger = id(4), moderator = id(5);
const good = id(10), draft = id(11), scheduled = id(12), hidden = id(13), inactive = id(14), archived = id(15), draftStatus = id(16);
const variant = id(30);
const secret = "PRIVATE_IMPORT_METADATA_MUST_NOT_LEAK";

function product(pid: string, changes: Partial<Product> = {}): Product {
  return {
    id: pid, title: `Item ${pid.slice(-2)}`, slug: `item-${pid.slice(-2)}`, description: "Real item",
    status: "published", is_active: true, archived_at: null, draft_of: null,
    publish_at: null, catalog_visible: true, product_kind: "physical",
    price_cents: 1200, currency: "MYR", fulfillment_type: "physical", requires_package: true,
    primary_media: "https://cdn.example/item.png", product_images: [],
    metadata: { importer_secret: secret, parcel: { weight_g: 400, length_cm: 20, width_cm: 15, height_cm: 5 } },
    weight_g: 400, length_cm: 20, width_cm: 15, height_cm: 5,
    product_variants: [{ id: variant, sku: `SKU-${pid.slice(-2)}`, stock: 4, price_cents: 1200 }],
    ...changes,
  };
}

function call(userId = admin, productIds?: string[]) {
  return (exportStoreParcels as unknown as (args: { data: unknown; context: unknown }) => Promise<{ base64: string; rowCount: number; scope: { products: number }; selected: boolean }>)({
    data: { format: "tiktok", ...(productIds ? { product_ids: productIds } : {}) },
    context: { userId, supabase: client("caller") },
  });
}

beforeEach(() => {
  h.roles = { [admin]: ["admin"], [manager]: ["store_manager"], [superAdmin]: ["super_admin"], [stranger]: ["user"], [moderator]: ["moderator"] };
  h.roleError = null;
  h.products = [product(good)];
  h.parcels = [];
  h.parcelError = null;
  h.parcelThrows = false;
  h.nullParcels = false;
  h.callerAllowed = false;
  h.productError = null;
  h.calls = [];
});

describe("parcel export staff and catalog boundary", () => {
  it.each([["admin", admin], ["store manager", manager], ["super admin", superAdmin]])(
    "lets %s export with the service projection after the real role check", async (_role, userId) => {
      const result = await call(userId);
      expect(result.rowCount).toBe(1);
      expect(Buffer.from(result.base64, "base64").subarray(0, 2).toString()).toBe("PK");
      const productRead = h.calls.findIndex((c) => c.source === "service" && c.table === "products" && c.op === "select");
      const roleRead = h.calls.findIndex((c) => c.source === "service" && c.table === "user_roles" && c.op === "execute");
      expect(roleRead).toBeGreaterThanOrEqual(0);
      expect(productRead).toBeGreaterThan(roleRead);
      expect(h.calls.some((c) => c.source === "caller" && c.table === "products")).toBe(false);
      const columns = String(h.calls[productRead].args[0]);
      expect(columns).toContain("metadata");
      expect(columns).not.toMatch(/(^|,)\s*\*/);
      const files = unzipSync(new Uint8Array(Buffer.from(result.base64, "base64")));
      const xml = Object.entries(files).filter(([name]) => name.endsWith(".xml")).map(([, data]) => strFromU8(data)).join("\n");
      expect(xml).toContain("SKU-10");
      expect(xml).not.toContain(secret);
    },
  );

  it.each([["ordinary user", stranger], ["moderator", moderator]])("denies %s before any product or parcel read", async (_role, userId) => {
    await expect(call(userId)).rejects.toThrow(/staff access required/i);
    expect(h.calls.some((c) => c.table === "products" || c.table === "product_parcels")).toBe(false);
  });

  it("fails closed on a role-read error", async () => {
    h.roleError = { code: "42501", message: "role service unavailable" };
    await expect(call()).rejects.toThrow(/role service unavailable/i);
    expect(h.calls.some((c) => c.table === "products" || c.table === "product_parcels")).toBe(false);
  });

  it("excludes draft copies, future, hidden, inactive, archived and draft-status products in all and selected exports", async () => {
    h.callerAllowed = true;
    h.products = [product(good), product(draft, { draft_of: good }), product(scheduled, { publish_at: "2999-01-01T00:00:00Z" }),
      product(hidden, { catalog_visible: false }), product(inactive, { is_active: false }),
      product(archived, { archived_at: "2026-01-01T00:00:00Z" }), product(draftStatus, { status: "draft" })];
    expect((await call()).scope.products).toBe(1);
    const selected = await call(admin, [good, draft, scheduled, hidden, inactive, archived, draftStatus]);
    expect(selected.selected).toBe(true);
    expect(selected.scope.products).toBe(1);
  });

  it.each(["42P01", "PGRST205"])("falls back to verified product parcel fields when the override table is absent (%s)", async (code) => {
    h.callerAllowed = true;
    h.parcelError = { code, message: "product_parcels missing" };
    expect((await call()).rowCount).toBe(1);
  });

  it.each([
    ["permission denied", { code: "42501", message: "denied" }],
    ["unavailable service", { code: "PGRST003", message: "pool timeout" }],
    ["missing override column", { code: "42703", message: "weight column missing" }],
  ])("fails the export when parcel overrides return %s", async (_name, error) => {
    h.callerAllowed = true;
    h.parcelError = error;
    await expect(call()).rejects.toThrow(/parcel.*(unavailable|failed|load)/i);
  });

  it("fails the export on a thrown network error or malformed parcel response", async () => {
    h.callerAllowed = true;
    h.parcelThrows = true;
    await expect(call()).rejects.toThrow(/parcel.*(unavailable|failed|load)/i);
    h.parcelThrows = false;
    h.nullParcels = true;
    await expect(call()).rejects.toThrow(/parcel.*(unavailable|failed|load)/i);
  });

  it("uses a successful variant override and scopes its read to eligible products", async () => {
    h.callerAllowed = true;
    h.products = [product(good), product(draft, { draft_of: good })];
    h.parcels = [{ product_id: good, variant_id: variant, weight_g: 850, length_cm: 25, width_cm: 16, height_cm: 6 }];
    const result = await call();
    expect(result.rowCount).toBe(1);
    const parcelFilter = h.calls.find((c) => c.table === "product_parcels" && c.op === "in");
    expect(parcelFilter?.args).toEqual(["product_id", [good]]);
    const files = unzipSync(new Uint8Array(Buffer.from(result.base64, "base64")));
    const xml = Object.entries(files).filter(([name]) => name.endsWith(".xml")).map(([, data]) => strFromU8(data)).join("\n");
    expect(xml).toMatch(/>850</);
  });
});
