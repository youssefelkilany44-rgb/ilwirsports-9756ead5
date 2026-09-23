import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  PUBLIC_PRODUCT_COLUMNS,
  PublicCatalogueError,
  hydratePublicProductChildren,
} from "@/lib/store-public-catalogue.server";

/**
 * Measured against the live database with the anon publishable key, 2026-09-07,
 * BEFORE this boundary existed:
 *
 *   GET /rest/v1/products         -> 200 []
 *   GET /rest/v1/product_variants -> 200 []
 *   GET /rest/v1/product_images   -> 200 []
 *   https://ilwirsports.app/store -> 200, zero /product/ links, zero prices
 *
 * Two separate defects with one fix. The catalogue was invisible to every guest
 * and every crawler because RLS filtered anon to nothing and said nothing about
 * it; and the proposed repair — a SELECT policy on the raw table — would have
 * published `products.metadata`, which carries importer provenance.
 *
 * Row behaviour is proven in SQL by scripts/verify-commerce-migrations.mjs.
 * These tests pin the parts that live in TypeScript: that the public read paths
 * go through the contract, and that a broken child read is loud.
 */

const migration = readFileSync(
  "supabase/migrations/20260907040000_products_public_read_anon.sql",
  "utf8",
);
const reconciliationMigration = readFileSync(
  "supabase/migrations/20260912100000_public_catalogue_boundary_reconcile.sql",
  "utf8",
);
const variantRepairMigration = readFileSync(
  "supabase/migrations/20260914114611_9e70aca5-1d6f-4274-b922-90d69f016948.sql",
  "utf8",
);
/**
 * Statements only. The header comment explains why security_invoker is wrong
 * and why subtraction is wrong, so an assertion against the whole file matches
 * its own explanation and passes (or fails) for the wrong reason.
 */
const statements = migration
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n");

function fakeClient(tables: Record<string, { data?: any[]; error?: { message: string } }>) {
  const calls: { table: string; columns: string }[] = [];
  return {
    calls,
    from(table: string) {
      const builder: any = {
        select(columns: string) {
          calls.push({ table, columns });
          return builder;
        },
        in() {
          return Promise.resolve(tables[table] ?? { data: [], error: null });
        },
      };
      return builder;
    },
  };
}

describe("the public read path goes through the contract, not the table", () => {
  const publicSources = {
    "src/lib/store.functions.ts": readFileSync("src/lib/store.functions.ts", "utf8"),
    "src/lib/home.functions.ts": readFileSync("src/lib/home.functions.ts", "utf8"),
    "src/routes/api/public/schema-smoke.ts": readFileSync(
      "src/routes/api/public/schema-smoke.ts",
      "utf8",
    ),
  };

  it("listProducts and getProduct read store_public_products", () => {
    const store = publicSources["src/lib/store.functions.ts"];
    // Two public entry points, both on the view.
    expect(store.match(/PUBLIC_PRODUCTS_VIEW/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it("no public-client path selects the raw products table any more", () => {
    for (const [file, source] of Object.entries(publicSources)) {
      // supabaseAdmin (service_role) reads of `products` are legitimate and
      // stay: the private model is exactly what an admin path should read.
      // The credential is named on the line that opens the query builder, not
      // on the `.from(...)` line — so look at the statement, not the line. A
      // line-scoped grep here reported the admin founding-campaign read as a
      // public leak.
      let cursor = 0;
      let publicReads = 0;
      for (;;) {
        const at = source.indexOf('.from("products")', cursor);
        if (at === -1) break;
        cursor = at + 1;
        // supabaseAdmin (service_role) reads of `products` are legitimate and
        // stay: the private model is exactly what an admin path should read.
        if (!/supabaseAdmin/.test(source.slice(Math.max(0, at - 240), at))) publicReads += 1;
      }
      expect(
        publicReads,
        `${file} still reads the raw products table with a public credential`,
      ).toBe(0);
    }
  });

  it("the PDP no longer projects every column it happens to find", () => {
    const store = publicSources["src/lib/store.functions.ts"];
    // `select("*, product_images(*), ...)` was the leak: any column added to
    // products later would have been public on the next deploy.
    expect(store).not.toContain('.select(\n        "*, product_images(*)');
    expect(PUBLIC_PRODUCT_COLUMNS).not.toContain("*");
  });

  it("the projection never names a column the contract deliberately drops", () => {
    for (const secret of ["version_id", "draft_of", "archived_at"]) {
      expect(PUBLIC_PRODUCT_COLUMNS, `${secret} is not public`).not.toContain(secret);
    }
    // NEGATIVE CONTROL: the projection is not simply empty.
    expect(PUBLIC_PRODUCT_COLUMNS).toContain("price_cents");
    expect(PUBLIC_PRODUCT_COLUMNS).toContain("slug");
  });
});

describe("child hydration is explicit, and loud when it fails", () => {
  const products = [{ id: "p1", slug: "jersey" }];

  it("attaches images, variants and each variant's package", async () => {
    const client = fakeClient({
      store_public_product_images: {
        data: [
          { id: "i2", product_id: "p1", url: "b.png", position: 2 },
          { id: "i1", product_id: "p1", url: "a.png", position: 1 },
        ],
      },
      store_public_product_variants: {
        data: [{ id: "v1", product_id: "p1", package_id: "k1", sku: "S", stock: 3, sort: 0 }],
      },
      store_public_product_packages: {
        data: [{ id: "k1", product_id: "p1", code: "KIT", title: "Match Kit" }],
      },
    });
    const [product] = (await hydratePublicProductChildren(client, products)) as any[];
    expect(product.product_images.map((i: any) => i.url)).toEqual(["a.png", "b.png"]);
    expect(product.product_variants[0].product_packages.code).toBe("KIT");
  });

  it("leaves a variant with no package null rather than inventing one", async () => {
    const client = fakeClient({
      store_public_product_variants: {
        data: [{ id: "v1", product_id: "p1", package_id: null, sku: "S" }],
      },
    });
    const [product] = (await hydratePublicProductChildren(client, products)) as any[];
    expect(product.product_variants[0].product_packages).toBeNull();
  });

  it("THROWS when a child read is denied instead of returning a product with no price", async () => {
    // The failure this exists to prevent: a permission error rendered as an
    // empty variant array, which the PDP shows as a product with no Buy button
    // and HTTP 200. That is how an outage becomes invisible.
    const client = fakeClient({
      store_public_product_variants: { error: { message: "permission denied for view" } },
    });
    await expect(hydratePublicProductChildren(client, products)).rejects.toBeInstanceOf(
      PublicCatalogueError,
    );
  });

  it("does no work, and no round trips, for an empty catalogue page", async () => {
    const client = fakeClient({});
    expect(await hydratePublicProductChildren(client, [])).toEqual([]);
    expect(client.calls).toHaveLength(0);
  });
});

describe("the migration publishes a contract and closes the table", () => {
  it("creates the four public views as security barriers", () => {
    for (const view of [
      "store_public_products",
      "store_public_product_images",
      "store_public_product_variants",
      "store_public_product_packages",
    ]) {
      expect(migration).toContain(`create view public.${view}\n  with (security_barrier = true)`);
      expect(migration).toContain(`grant select on public.${view}`);
    }
  });

  it("revokes the raw catalogue from anon AND from ordinary authenticated users", () => {
    for (const table of ["products", "product_variants", "product_images", "product_packages"]) {
      expect(migration).toMatch(
        new RegExp(`revoke all on public\\.${table}\\s+from anon, authenticated;`),
      );
    }
    // Signing in is not a privilege on the catalogue.
    expect(migration).not.toMatch(/grant select on public\.products to authenticated/);
  });

  it("drops the unsafe raw-table policy this file used to contain", () => {
    expect(statements).toContain('drop policy if exists "products public read" on public.products');
    expect(statements).not.toMatch(/create policy "products public read"/);
  });

  it("builds metadata from an allowlist rather than subtracting private keys", () => {
    // Subtraction is the bug: it is only ever as current as the last person who
    // remembered to add the new admin key to the deny list.
    expect(statements).not.toMatch(/metadata\s*-\s*'/);
    expect(statements).toContain("jsonb_object_agg");
    expect(statements).toContain("allowed.jtype = jsonb_typeof(entry.value)");
  });

  it("does not use security_invoker, which would return nothing to a denied caller", () => {
    expect(statements).not.toContain("security_invoker");
    // Owner evaluation is only safe because each view carries its own filter.
    expect(migration).toContain("and p.archived_at is null");
    expect(migration).toContain("and p.draft_of is null");
  });

  it("drops no table, column or row", () => {
    const statements = migration
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");
    expect(statements).not.toMatch(/drop table/i);
    expect(statements).not.toMatch(/drop column/i);
    expect(statements).not.toMatch(/delete from/i);
    expect(statements).not.toMatch(/truncate\s+(table\s+)?public\./i);
  });
});

describe("the final reconciliation keeps one explicit public boundary", () => {
  it("restores owner-evaluated security-barrier views and removes raw grants", () => {
    const statements = reconciliationMigration
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");

    expect(statements).not.toMatch(/security_invoker/i);
    expect(statements).toMatch(
      /create view public\.store_public_products\s+with \(security_barrier = true\)/i,
    );
    expect(statements).toMatch(
      /revoke all privileges on public\.products,[\s\S]*from public, anon, authenticated;/i,
    );
    expect(statements).toMatch(
      /grant select on public\.store_public_products,[\s\S]*to service_role;/i,
    );
    expect(statements).not.toMatch(/grant select(?:\s*\([^)]*\))? on public\.products\s+to/i);
    expect(statements).toContain("v.gtin, v.mpn");
    expect(statements).toContain("google_product_category");
    expect(statements).toContain("availability_date");
  });

  it("exposes the metadata helper as a public RPC but keeps the by-id helper server-only", () => {
    expect(reconciliationMigration).toContain(
      "grant execute on function public.store_public_product_metadata(jsonb, text)\n  to anon, authenticated, service_role;",
    );
    expect(reconciliationMigration).toContain(
      "revoke all on function public.store_public_product_metadata_by_id(uuid)\n  from public, anon, authenticated;",
    );
  });
});

describe("the later variant repair preserves a queryable public parent view", () => {
  it("changes view options instead of recreating store_public_products from itself", () => {
    const statements = variantRepairMigration
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n");

    expect(statements).toMatch(
      /alter view public\.store_public_products\s+set \(security_barrier = true, security_invoker = false\)/i,
    );
    expect(statements).not.toMatch(
      /create or replace view public\.store_public_products[\s\S]*select \* from public\.store_public_products/i,
    );
  });
});
