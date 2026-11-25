import type { ProductDetailReadClient } from "@/lib/mcp/product-detail-read.server";

export const DETAIL_PRODUCT = "11111111-1111-4111-8111-111111111111";
export const DETAIL_OTHER_PRODUCT = "22222222-2222-4222-8222-222222222222";
export const DETAIL_VARIANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
export const DETAIL_IMAGE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
export const DETAIL_ASSET = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
export const DETAIL_PRIVATE = "PRIVATE_DETAIL_STORAGE_OR_BACKEND_SENTINEL";
export type DetailRow = Record<string, unknown>;
export type DetailTable =
  | "products"
  | "product_variants"
  | "product_images"
  | "product_digital_assets";
export interface DetailRead {
  table: DetailTable;
  attempt: number;
  columns: string[];
  exact: boolean;
  limit: number;
  filters: Array<{ column: string; value: string | boolean }>;
  order: Array<{ column: string; ascending: boolean }>;
}
export interface DetailControl {
  cap?: number;
  throws?: boolean;
  response?: unknown;
  respond?: (read: DetailRead, selected: DetailRow[], count: number) => unknown;
}
interface Query extends PromiseLike<unknown> {
  select(columns: string, options: { count: "exact" }): Query;
  eq(column: string, value: string | boolean): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(value: number): Query;
  insert(value: unknown): never;
  update(value: unknown): never;
  delete(): never;
}

export function detailVariant(index = 1, overrides: DetailRow = {}): DetailRow {
  return {
    id: index === 1 ? DETAIL_VARIANT : "aaaaaaaa-aaaa-4aaa-8aaa-" + String(index).padStart(12, "0"),
    product_id: DETAIL_PRODUCT,
    package_id: null,
    sku: null,
    size: null,
    color: null,
    price_cents: null,
    stock: 4,
    sort: index,
    gtin: null,
    mpn: null,
    reserved: 3,
    internal_cost: DETAIL_PRIVATE,
    ...overrides,
  };
}
export function detailImage(index = 1, overrides: DetailRow = {}): DetailRow {
  return {
    id: index === 1 ? DETAIL_IMAGE : "bbbbbbbb-bbbb-4bbb-8bbb-" + String(index).padStart(12, "0"),
    product_id: DETAIL_PRODUCT,
    url: "https://cdn.example/jersey.webp",
    alt: null,
    position: index,
    version_id: DETAIL_PRIVATE,
    ...overrides,
  };
}
export function detailProduct(overrides: DetailRow = {}): DetailRow {
  return {
    id: DETAIL_PRODUCT,
    title: "ILWIR Match Jersey",
    slug: "ilwir-match-jersey",
    description: "Stored public description",
    price_cents: 12900,
    compare_at_price_cents: null,
    currency: "MYR",
    status: "draft",
    product_kind: "physical",
    billing_model: null,
    inventory_policy: null,
    fulfillment_type: null,
    delivery_method: null,
    payment_policy: null,
    requires_package: false,
    external_url: null,
    preorder: false,
    is_active: false,
    catalog_visible: false,
    archived_at: null,
    created_at: "2026-11-01T00:00:00.000001Z",
    updated_at: "2026-11-25T00:00:00.000002Z",
    faq: null,
    metadata: { seo_title: "Match Jersey", seo_description: null, internal_token: DETAIL_PRIVATE },
    admin_notes: DETAIL_PRIVATE,
    payment_rails: { private: DETAIL_PRIVATE },
    ...overrides,
  };
}
export function detailAsset(overrides: DetailRow = {}): DetailRow {
  return {
    id: DETAIL_ASSET,
    product_id: DETAIL_PRODUCT,
    is_current: true,
    storage_path: DETAIL_PRIVATE,
    filename: DETAIL_PRIVATE,
    created_by: DETAIL_PRIVATE,
    ...overrides,
  };
}
const hasOwn = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
const record = (value: unknown): value is DetailRow =>
  value !== null && typeof value === "object" && !Array.isArray(value);
function equal(left: unknown, right: unknown) {
  return typeof left === "string" &&
    typeof right === "string" &&
    left.length === 36 &&
    right.length === 36
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}
function projected(row: DetailRow, columns: string[]): DetailRow {
  return Object.fromEntries(
    columns.map((column) => {
      const path = /^([a-z_]+):metadata->([a-z_]+)$/.exec(column);
      if (path) {
        const metadata = row.metadata;
        return [path[1], record(metadata) && hasOwn(metadata, path[2]) ? metadata[path[2]] : null];
      }
      return [column, row[column]];
    }),
  );
}

/** Database boundary only. Filtering, exact pre-cap counts, order, projection
 * and provider truncation are executed rather than replaced with tool results. */
export function createDetailBoundary() {
  const tables: Record<DetailTable, DetailRow[]> = {
    products: [detailProduct()],
    product_variants: [detailVariant()],
    product_images: [detailImage()],
    product_digital_assets: [detailAsset()],
  };
  const controls: Partial<Record<DetailTable, DetailControl>> = {};
  const reads: DetailRead[] = [];
  const writes: Array<{ table: string; operation: string; value?: unknown }> = [];
  const calls: Record<DetailTable, number> = {
    products: 0,
    product_variants: 0,
    product_images: 0,
    product_digital_assets: 0,
  };
  function query(table: DetailTable): Query {
    let columns: string[] = [];
    let exact = false;
    let limit = Infinity;
    const filters: DetailRead["filters"] = [];
    const ordering: DetailRead["order"] = [];
    const execute = () => {
      const read: DetailRead = {
        table,
        attempt: ++calls[table],
        columns: [...columns],
        exact,
        limit,
        filters: [...filters],
        order: [...ordering],
      };
      reads.push(read);
      const control = controls[table] ?? {};
      if (control.throws) throw new Error(DETAIL_PRIVATE);
      if (hasOwn(control, "response")) return control.response;
      const matching = tables[table].filter((row) =>
        filters.every((filter) => equal(row[filter.column], filter.value)),
      );
      matching.sort((a, b) => {
        for (const item of ordering) {
          const left = a[item.column],
            right = b[item.column],
            direction = item.ascending ? 1 : -1;
          if (typeof left === "number" && typeof right === "number" && left !== right)
            return (left < right ? -1 : 1) * direction;
          if (typeof left === "string" && typeof right === "string" && left !== right)
            return (left < right ? -1 : 1) * direction;
        }
        return 0;
      });
      const selected = matching
        .slice(0, Math.min(limit, control.cap ?? Infinity))
        .map((row) => projected(row, columns));
      if (control.respond) return control.respond(read, selected, matching.length);
      return { data: selected, error: null, ...(exact ? { count: matching.length } : {}) };
    };
    const write = (operation: string, value?: unknown): never => {
      writes.push({ table, operation, value });
      throw new Error("Unexpected detail mutation");
    };
    const builder: Query = {
      select(value, options) {
        columns = value.split(",").map((part) => part.trim());
        exact = options.count === "exact";
        return builder;
      },
      eq(column, value) {
        filters.push({ column, value });
        return builder;
      },
      order(column, options) {
        ordering.push({ column, ascending: options.ascending });
        return builder;
      },
      limit(value) {
        limit = value;
        return builder;
      },
      then(resolve, reject) {
        return Promise.resolve().then(execute).then(resolve, reject);
      },
      insert(value) {
        return write("insert", value);
      },
      update(value) {
        return write("update", value);
      },
      delete() {
        return write("delete");
      },
    };
    return builder;
  }
  const client: ProductDetailReadClient = {
    from(table) {
      if (!hasOwn(tables, table)) throw new Error("Unexpected detail table");
      return query(table as DetailTable);
    },
  };
  return { tables, controls, reads, writes, client };
}
