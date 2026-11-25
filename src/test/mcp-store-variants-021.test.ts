// 021 T042 / PIP 08-07 / T047 G7 — confirmed, atomic variant replacement proven on PGlite. The shipped
// migrations are applied from their files. Every refusal must leave the variant set unchanged and write no
// audit row; a changed commit writes exactly one audit row keyed by idempotency_key; a retry replays it.
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const SAFE_DELETE = readFileSync(join(ROOT, "supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8");
const VARIANTS = readFileSync(join(ROOT, "supabase/migrations/20261017095000_store_variants_confirm.sql"), "utf8");

const FENCE = readFileSync(join(ROOT, "supabase/migrations/20261124183000_omnicommerce_variant_reservation_fence.sql"), "utf8");

const ACTOR = "00000000-0000-4000-8000-0000000000e1";
const VIEWER = "00000000-0000-4000-8000-0000000000e2";
const P1 = "00000000-0000-4000-8000-0000000000f1";
const P2 = "00000000-0000-4000-8000-0000000000f2";
const V1 = "00000000-0000-4000-8000-0000000000a1";
const V2 = "00000000-0000-4000-8000-0000000000a2";
const V3 = "00000000-0000-4000-8000-0000000000a3";
const OTHER = "00000000-0000-4000-8000-0000000000b9";
const O1 = "00000000-0000-4000-8000-0000000000c1";

describe("021 T042 confirmed variant replacement on PGlite", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
      create type public.app_role as enum ('admin','super_admin','store_manager','tournament_manager','moderator','user');
      create table public.user_roles(user_id uuid, role public.app_role);
      create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as $$
        select exists(select 1 from public.user_roles where user_id = _user_id and (role = _role or (_role = 'admin' and role = 'super_admin')))
      $$;
      create table public.products(id uuid primary key, title text not null, product_kind text, price_cents integer,
        is_active boolean default false, status text default 'draft', catalog_visible boolean default false);
      create table public.product_variants(id uuid primary key default gen_random_uuid(),
        product_id uuid not null references public.products(id) on delete cascade,
        sku text unique, size text, color text, stock integer not null default 0, reserved integer not null default 0, price_cents integer, package_id uuid);
      create table public.orders(id uuid primary key default gen_random_uuid());
      create table public.order_items(id uuid primary key default gen_random_uuid(),
        order_id uuid references public.orders(id) on delete cascade,
        variant_id uuid not null references public.product_variants(id) on delete restrict);
      create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null,
        entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
      insert into public.user_roles values ('${ACTOR}','store_manager'), ('${VIEWER}','user');
      insert into public.products(id,title,product_kind,price_cents) values ('${P1}','Kit','physical',1000), ('${P2}','Other','physical',1000);
      insert into public.product_variants(id,product_id,sku,size,stock,price_cents) values
        ('${V1}','${P1}','SKU-1','M',4,1000), ('${V2}','${P1}','SKU-2','L',2,1500), ('${V3}','${P1}','SKU-3','S',9,800),
        ('${OTHER}','${P2}','SKU-X',null,1,700);
      insert into public.orders(id) values ('${O1}');
      insert into public.order_items(order_id, variant_id) values ('${O1}','${V2}');
    `);
    await db.exec(SAFE_DELETE);
    await db.exec(VARIANTS);
    await db.exec(FENCE);
  });

  afterAll(async () => {
    await db?.close();
  });

  const snapshot = async (product: string) =>
    (await db.query<{ s: any }>(
      "select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) as s from public.product_variants v where v.product_id = $1",
      [product],
    )).rows[0].s;
  const call = (actor: string, product: string, before: unknown, variants: unknown[], clear: boolean, key: string) =>
    db.query<{ out: any }>(
      "select public.confirm_store_variant_set($1::uuid, $2::uuid, 'store_set_variants', $3::jsonb, $4::jsonb, $5::boolean, $6) as out",
      [product, actor, JSON.stringify(before), JSON.stringify(variants), clear, key],
    );
  const count = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(sql, params)).rows[0].n;
  const skus = async (product: string) =>
    (await db.query<{ sku: string }>("select sku from public.product_variants where product_id=$1 order by sku", [product])).rows.map((r) => r.sku);

  it("replaces the set atomically: updates kept rows, adds a new one, drops an unordered one, one audit row", async () => {
    const before = await snapshot(P1);
    const r = await call(ACTOR, P1, before, [
      { id: V1, sku: "SKU-1", stock: 5, price_cents: 1000 },
      { id: V2, sku: "SKU-2", stock: 3, price_cents: 1500 },
      { sku: "SKU-4", size: "XL", stock: 2, price_cents: 900 },
    ], false, "k-replace");
    expect(r.rows[0].out.changed).toBe(true);
    expect(await skus(P1)).toEqual(["SKU-1", "SKU-2", "SKU-4"]);
    expect(await count("select count(*)::int as n from public.product_variants where id=$1", [V3])).toBe(0);
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='k-replace'")).toBe(1);
  });

  it("refuses to drop an ordered variant and leaves the set unchanged, including the new row in the same call", async () => {
    const before = await snapshot(P1);
    await expect(
      call(ACTOR, P1, before, [
        { id: V1, sku: "SKU-1", stock: 5, price_cents: 1000 },
        { sku: "SKU-5", stock: 1, price_cents: 500 },
      ], false, "k-ordered"),
    ).rejects.toThrow(/variant_has_orders/);
    expect(await skus(P1)).toEqual(["SKU-1", "SKU-2", "SKU-4"]);
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='k-ordered'")).toBe(0);
  });

  it("refuses an empty list unless clear is explicit, and clearing still refuses an ordered variant", async () => {
    const before = await snapshot(P1);
    await expect(call(ACTOR, P1, before, [], false, "k-empty")).rejects.toThrow(/empty_requires_clear/);
    await expect(call(ACTOR, P1, before, [], true, "k-clear")).rejects.toThrow(/variant_has_orders/);
    expect(await skus(P1)).toEqual(["SKU-1", "SKU-2", "SKU-4"]);
  });

  it("refuses a variant id that belongs to another product, and an unknown field", async () => {
    const before = await snapshot(P1);
    await expect(call(ACTOR, P1, before, [{ id: OTHER, sku: "SKU-X", stock: 1, price_cents: 700 }], false, "k-owned"))
      .rejects.toThrow(/not_owned/);
    await expect(call(ACTOR, P1, before, [{ sku: "SKU-9", stock: 1, price_cents: 700, gtin: "12345678" }], false, "k-field"))
      .rejects.toThrow(/unknown_field/);
    expect(await skus(P1)).toEqual(["SKU-1", "SKU-2", "SKU-4"]);
  });

  it("never reduces on-hand below an existing hold, or drops a held variant", async () => {
    await db.query("update public.product_variants set reserved=1 where id=$1",[V1]);
    const before=await snapshot(P1);
    const same=(before as Array<Record<string,any>>).map(v=>({id:v.id,sku:v.sku,size:v.size,color:v.color,stock:v.stock,price_cents:v.price_cents,package_id:v.package_id}));
    await expect(call(ACTOR,P1,before,same.map(v=>v.id===V1?{...v,stock:0}:v),false,"k-held-floor")).rejects.toThrow(/inventory_reserved_stock/);
    await expect(call(ACTOR,P1,before,same.filter(v=>v.id!==V1),false,"k-held-drop")).rejects.toThrow(/inventory_reserved_stock/);
    expect(await snapshot(P1)).toEqual(before);
    await db.query("update public.product_variants set reserved=0 where id=$1",[V1]);
  });

  it("refuses a stale preview and changes nothing", async () => {
    const before = await snapshot(P1);
    await db.exec(`update public.product_variants set stock = 99 where id = '${V1}';`);
    await expect(call(ACTOR, P1, before, [{ id: V1, sku: "SKU-1", stock: 1, price_cents: 1000 }], false, "k-stale"))
      .rejects.toThrow(/stale_preview/);
    expect((await db.query<{ stock: number }>("select stock from public.product_variants where id=$1", [V1])).rows[0].stock).toBe(99);
  });

  it("rolls the whole call back on a duplicate SKU, so no variant is partly written", async () => {
    const before = await snapshot(P1);
    await expect(call(ACTOR, P1, before, [
      { id: V1, sku: "SKU-2", stock: 7, price_cents: 1000 },
      { id: V2, sku: "SKU-2", stock: 3, price_cents: 1500 },
    ], false, "k-dupe")).rejects.toThrow(/duplicate key|unique/i);
    expect((await db.query<{ stock: number }>("select stock from public.product_variants where id=$1", [V1])).rows[0].stock).toBe(99);
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='k-dupe'")).toBe(0);
  });

  it("writes nothing for an identical request, and no audit row", async () => {
    const before = await snapshot(P1);
    const current = before as Array<Record<string, any>>;
    const same = current.map((v) => ({ id: v.id, sku: v.sku, size: v.size, color: v.color, stock: v.stock, price_cents: v.price_cents, package_id: v.package_id }));
    const r = await call(ACTOR, P1, before, same, false, "k-noop");
    expect(r.rows[0].out).toEqual({ changed: false, audit_id: null });
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='k-noop'")).toBe(0);
  });

  it("binds replay to original snapshot, variant payload and clear flag", async () => {
    const first = (await db.query<{ id: string; before: unknown; omni_variant_request: {variants: unknown[]; clear: boolean} }>("select id,before,omni_variant_request from public.store_audit_log where idempotency_key='k-replace'")).rows[0];
    const original = first.omni_variant_request;
    const current = await snapshot(P1);
    const r = await call(ACTOR, P1, first.before, original.variants, original.clear, "k-replace");
    expect(r.rows[0].out).toEqual({ changed: false, audit_id: first.id });
    await expect(call(ACTOR, P1, first.before, [{ sku: "SKU-Z", stock: 1, price_cents: 1 }], false, "k-replace")).rejects.toThrow(/idempotency_conflict/);
    await expect(call(ACTOR, P1, [], original.variants, false, "k-replace")).rejects.toThrow(/idempotency_conflict/);
    await expect(call(ACTOR, P1, first.before, original.variants, true, "k-replace")).rejects.toThrow(/idempotency_conflict/);
    expect(await snapshot(P1)).toEqual(current);
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='k-replace'")).toBe(1);
    await db.exec("update public.store_audit_log set omni_variant_request=null where idempotency_key='k-replace'");
    await expect(call(ACTOR, P1, first.before, original.variants, false, "k-replace")).rejects.toThrow(/idempotency_conflict/);
  });

  it("refuses a caller with no store authority, before any write", async () => {
    const before = await snapshot(P1);
    await expect(call(VIEWER, P1, before, [{ id: V1, sku: "SKU-1", stock: 5, price_cents: 1000 }], false, "k-viewer"))
      .rejects.toThrow(/forbidden/);
  });
});
