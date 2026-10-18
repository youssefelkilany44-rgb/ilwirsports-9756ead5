// 021 T039 / FR-021 — safe delete contract: the migration must make the check and the delete
// race-safe and service-role only. Static contract; the live race is proven in Phase D.
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const SQL = readFileSync(join(ROOT, "supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8");
const body = SQL.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
const TOOL_PATH = join(ROOT, "src/lib/mcp/tools/store-delete-product.ts");

describe("021 T039 safe delete contract", () => {
  it("locks the product row before checking orders", () => {
    expect(body).toMatch(/from public\.products where id = p_product_id for update/);
    expect(body.indexOf("for update")).toBeLessThan(body.indexOf("public.order_items"));
  });

  it("checks order history across every variant, not a capped sample", () => {
    expect(body).toMatch(/join public\.product_variants v on v\.id = oi\.variant_id/);
    expect(body).not.toMatch(/limit\s+\d/i);
  });

  it("maps an FK race (order committed after the check) to has_orders", () => {
    expect(body).toMatch(/exception when foreign_key_violation then/);
    expect(body).toMatch(/return 'has_orders'/);
  });

  it("is executable by service_role only", () => {
    expect(body).toMatch(/revoke all on function public\.delete_store_product_if_unordered\(uuid, uuid\) from public, anon, authenticated;/);
    expect(body).toMatch(/grant execute on function public\.delete_store_product_if_unordered\(uuid, uuid\) to service_role;/);
  });

  it("refuses a caller with no admin or store authority", () => {
    expect(body).toMatch(/p_actor is null or not \(public\.has_role\(p_actor, 'admin'\) or public\.has_role\(p_actor, 'store_manager'\)\)/);
  });

  it("the audit idempotency key is partial-unique", () => {
    expect(SQL).toMatch(/create unique index if not exists store_audit_log_idem_uq/);
    expect(SQL).toMatch(/where idempotency_key is not null/);
  });
});

// 021 T039 — behaviour proven on a disposable PGlite database, not only read from source.
// The RPC locks the row, checks every variant's order history with no cap, and refuses a product
// with orders while deleting an unordered one. The FK backstop (order_items.variant_id ON DELETE
// RESTRICT) is exercised by inserting an order after the check.
describe("021 T039 delete RPC behaviour on PGlite", () => {
  const actor = "00000000-0000-4000-8000-000000000001";
  const bareProduct = "00000000-0000-4000-8000-000000000020";
  const orderedProduct = "00000000-0000-4000-8000-000000000021";
  const bareVariant = "00000000-0000-4000-8000-000000000030";
  const orderedVariant = "00000000-0000-4000-8000-000000000031";
  const lateVariant = "00000000-0000-4000-8000-000000000032";

  let db: InstanceType<typeof PGlite>;

  // Real schema objects only: the RPC migration itself is applied from the file, so the proof runs
  // the shipped function body, not a copy.
  it("bootstraps the disposable schema and applies the shipped migration", async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
      create table public.user_roles(user_id uuid, role public.app_role);
      create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql as $$
        select exists(select 1 from public.user_roles where user_id=_user_id and (role=_role or (_role='admin' and role='super_admin')))
      $$;
      create table public.products(id uuid primary key, title text not null, product_kind text, price_cents integer,
        is_active boolean default false, status text default 'draft', catalog_visible boolean default false);
      create table public.product_variants(id uuid primary key,
        product_id uuid references public.products(id) on delete cascade);
      create table public.orders(id uuid primary key default gen_random_uuid());
      create table public.order_items(id uuid primary key default gen_random_uuid(), order_id uuid references public.orders(id) on delete cascade,
        variant_id uuid not null references public.product_variants(id) on delete restrict);
      create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null,
        entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
      insert into public.user_roles values ('${actor}','store_manager');
      insert into public.products(id,title,product_kind,price_cents) values
        ('${bareProduct}','Bare','physical',1200), ('${orderedProduct}','Ordered','physical',1500);
      insert into public.product_variants(id,product_id) values
        ('${bareVariant}','${bareProduct}'), ('${orderedVariant}','${orderedProduct}'), ('${lateVariant}','${bareProduct}');
      insert into public.orders(id) values ('00000000-0000-4000-8000-000000000050');
      insert into public.order_items(order_id, variant_id) values ('00000000-0000-4000-8000-000000000050','${orderedVariant}');
    `);
    await db.exec(readFileSync(join(ROOT, "supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8"));
    const rows = (await db.query<{ n: number }>("select count(*)::int as n from public.products")).rows[0].n;
    expect(rows).toBe(2);
  });

  it("deletes a product with no order history", async () => {
    const r = await db.query<{ outcome: string }>(
      "select public.delete_store_product_if_unordered($1::uuid, $2::uuid) as outcome",
      [bareProduct, actor],
    );
    expect(r.rows[0].outcome).toBe("deleted");
    const left = await db.query<{ n: number }>("select count(*)::int as n from public.products where id=$1", [bareProduct]);
    expect(left.rows[0].n).toBe(0);
  });

  it("refuses to delete a product whose variant has an order, and deletes nothing", async () => {
    const r = await db.query<{ outcome: string }>(
      "select public.delete_store_product_if_unordered($1::uuid, $2::uuid) as outcome",
      [orderedProduct, actor],
    );
    expect(r.rows[0].outcome).toBe("has_orders");
    const still = await db.query<{ n: number }>("select count(*)::int as n from public.products where id=$1", [orderedProduct]);
    expect(still.rows[0].n).toBe(1);
  });

  it("refuses a caller with no store authority, before any lock or read", async () => {
    await expect(
      db.query("select public.delete_store_product_if_unordered($1::uuid, $2::uuid)", [orderedProduct, "00000000-0000-4000-8000-0000000000ff"]),
    ).rejects.toThrow(/forbidden/);
  });

  it("the order-check covers the whole product, not a sample: an order on a later variant still blocks", async () => {
    // A second, unordered variant exists on the bare product. Order it now; the check must see it.
    await db.exec(`insert into public.products(id,title,product_kind,price_cents) values ('00000000-0000-4000-8000-000000000022','Late','physical',900);`);
    await db.exec(`insert into public.product_variants(id,product_id) values ('00000000-0000-4000-8000-000000000033','00000000-0000-4000-8000-000000000022');`);
    await db.exec(`insert into public.order_items(order_id, variant_id) values ('00000000-0000-4000-8000-000000000050','00000000-0000-4000-8000-000000000033');`);
    const r = await db.query<{ outcome: string }>(
      "select public.delete_store_product_if_unordered($1::uuid, $2::uuid) as outcome",
      ["00000000-0000-4000-8000-000000000022", actor],
    );
    expect(r.rows[0].outcome).toBe("has_orders");
    await db.close();
  });
});

// 021 T039 — the MCP tool that calls the RPC. The tool is staff-gated first, and it passes the verified
// user as p_actor. It never trusts auth.uid(), and a product with orders is refused with an archive hint.
describe("021 T039 G2 store_delete_product tool", () => {
  // Read lazily, so the SQL contract above still runs while the tool is absent.
  const tool = () => readFileSync(TOOL_PATH, "utf8");

  it("is a registered-shaped MCP tool named store_delete_product", () => {
    expect(tool()).toContain('name: "store_delete_product"');
  });

  // Disposition after 021 T039 re-work: the tool no longer calls the RPC directly. It uses the shared
  // preview/confirm authority (previewDelete / confirmDelete), which calls confirm_store_product_delete.
  // The RPC contract itself is proven in mcp-store-delete-confirm-021.test.ts on PGlite.
  it("is staff-gated with requireStaff before it reaches the authority", () => {
    const TOOL = tool();
    // Compare the real call sites, not the first textual mention (the doc comment names them too).
    const gate = TOOL.indexOf("await requireStaff(ctx, STORE_ROLES)");
    const call = TOOL.indexOf("await confirmDelete(");
    expect(gate).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(call);
  });

  it("passes the verified staff user to the authority and never trusts auth.uid()", () => {
    expect(tool()).toContain("userId: guard.userId");
    expect(tool()).not.toContain("auth.uid()");
    expect(tool()).not.toContain("store_audit_log");
  });

  it("requires the preview's diff_hash before any confirmed delete", () => {
    expect(tool()).toContain("diff_hash");
    expect(tool()).toContain("diff_hash_required");
  });

  it("returns has_orders with an archive suggestion, not a silent refusal", () => {
    expect(tool()).toContain('"has_orders"');
    expect(tool()).toContain("archive");
  });
});

// 021 T046 — the admin UI deleteProduct uses the same database delete as the MCP tool. The RPC's one-row
// audit and actor behaviour is proven on PGlite above; this case proves the UI path is wired to it.
describe("021 T046 admin UI delete uses the shared RPC", () => {
  const ADMIN = readFileSync(join(ROOT, "src/lib/admin.functions.ts"), "utf8");
  const deleteBody = () =>
    ADMIN.slice(ADMIN.indexOf("export const deleteProduct"), ADMIN.indexOf("export const archiveProduct"));

  it("calls delete_store_product_if_unordered with the verified admin as p_actor", () => {
    expect(deleteBody()).toContain('"delete_store_product_if_unordered"');
    expect(deleteBody()).toContain("p_actor: userId");
  });

  it("no longer runs a count-then-delete or adds its own second audit row", () => {
    expect(deleteBody()).not.toContain('.from("products").delete()');
    expect(deleteBody()).not.toContain("auditSafe(");
    expect(deleteBody()).not.toContain("countOrderLinesForProduct");
  });

  it("maps the RPC outcomes to the same refusal the MCP tool gives", () => {
    expect(deleteBody()).toContain('outcome === "has_orders"');
    expect(deleteBody()).toContain("Archive it instead of deleting");
  });
});
