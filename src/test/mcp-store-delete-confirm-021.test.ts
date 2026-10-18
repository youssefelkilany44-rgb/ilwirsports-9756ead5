// 021 T039 / PIP 08-03, 08-06 / T047 G2 — confirmed safe delete proven on a disposable PGlite database.
// The shipped migrations are applied from their files, so the proof runs the real function bodies.
// Each refusal must write zero rows and zero audit rows; a changed commit writes exactly one audit row
// carrying the verified actor and the idempotency key; a retry replays the original audit id.
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const SAFE_DELETE = readFileSync(join(ROOT, "supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8");
const CONFIRM = readFileSync(join(ROOT, "supabase/migrations/20261017094000_store_delete_confirm.sql"), "utf8");

const ACTOR = "00000000-0000-4000-8000-0000000000b1";
const VIEWER = "00000000-0000-4000-8000-0000000000b2";
const BARE = "00000000-0000-4000-8000-0000000000c1";
const ORDERED = "00000000-0000-4000-8000-0000000000c2";
const BARE_VARIANT = "00000000-0000-4000-8000-0000000000d1";
const ORDERED_VARIANT = "00000000-0000-4000-8000-0000000000d2";

describe("021 T039 confirmed safe delete on PGlite", () => {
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
      create table public.product_variants(id uuid primary key,
        product_id uuid references public.products(id) on delete cascade);
      create table public.orders(id uuid primary key default gen_random_uuid());
      create table public.order_items(id uuid primary key default gen_random_uuid(),
        order_id uuid references public.orders(id) on delete cascade,
        variant_id uuid not null references public.product_variants(id) on delete restrict);
      create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null,
        entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
      insert into public.user_roles values ('${ACTOR}','store_manager');
      insert into public.products(id,title,product_kind,price_cents) values
        ('${BARE}','Bare','physical',1200), ('${ORDERED}','Ordered','physical',1500);
      insert into public.product_variants(id,product_id) values ('${BARE_VARIANT}','${BARE}'), ('${ORDERED_VARIANT}','${ORDERED}');
      insert into public.orders(id) values ('00000000-0000-4000-8000-0000000000e1');
      insert into public.order_items(order_id, variant_id) values ('00000000-0000-4000-8000-0000000000e1','${ORDERED_VARIANT}');
    `);
    await db.exec(SAFE_DELETE);
    await db.exec(CONFIRM);
  });

  afterAll(async () => {
    await db?.close();
  });

  async function snapshot(id: string) {
    const r = await db.query<{ row: any }>("select to_jsonb(p) as row from public.products p where id = $1", [id]);
    return r.rows[0]?.row ?? null;
  }
  const count = async (sql: string, params: unknown[] = []) =>
    (await db.query<{ n: number }>(sql, params)).rows[0].n;

  it("deletes an unordered product and writes exactly one audit row with the verified actor and key", async () => {
    const before = await snapshot(BARE);
    const r = await db.query<{ out: any }>(
      "select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_delete_product', $3::jsonb, 'key-bare-1') as out",
      [BARE, ACTOR, JSON.stringify(before)],
    );
    expect(r.rows[0].out.outcome).toBe("deleted");
    expect(r.rows[0].out.changed).toBe(true);
    expect(await count("select count(*)::int as n from public.products where id=$1", [BARE])).toBe(0);
    const audit = await db.query<{ actor: string; action: string; idempotency_key: string }>(
      "select actor, action, idempotency_key from public.store_audit_log where entity_id=$1",
      [BARE],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].actor).toBe(ACTOR);
    expect(audit.rows[0].action).toBe("mcp.store_delete_product");
    expect(audit.rows[0].idempotency_key).toBe("key-bare-1");
  });

  it("replays the original audit id on a retry with the same key and writes no new audit row", async () => {
    const first = await db.query<{ id: string }>("select id from public.store_audit_log where idempotency_key='key-bare-1'");
    const r = await db.query<{ out: any }>(
      "select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_delete_product', $3::jsonb, 'key-bare-1') as out",
      [BARE, ACTOR, JSON.stringify({})],
    );
    expect(r.rows[0].out).toEqual({ outcome: "deleted", changed: false, audit_id: first.rows[0].id });
    expect(await count("select count(*)::int as n from public.store_audit_log where entity_id=$1", [BARE])).toBe(1);
  });

  it("refuses a stale preview and changes nothing, with zero audit rows", async () => {
    const before = await snapshot(ORDERED);
    await db.exec(`update public.products set title = 'Renamed after preview' where id = '${ORDERED}';`);
    await expect(
      db.query("select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_delete_product', $3::jsonb, 'key-stale')", [
        ORDERED, ACTOR, JSON.stringify(before),
      ]),
    ).rejects.toThrow(/stale_preview/);
    expect(await count("select count(*)::int as n from public.products where id=$1", [ORDERED])).toBe(1);
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='key-stale'")).toBe(0);
  });

  it("refuses a product with any order history and writes nothing, not even an audit row", async () => {
    const before = await snapshot(ORDERED);
    const r = await db.query<{ out: any }>(
      "select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_delete_product', $3::jsonb, 'key-ordered') as out",
      [ORDERED, ACTOR, JSON.stringify(before)],
    );
    expect(r.rows[0].out.outcome).toBe("has_orders");
    expect(await count("select count(*)::int as n from public.products where id=$1", [ORDERED])).toBe(1);
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='key-ordered'")).toBe(0);
  });

  it("refuses a caller with no store authority, and an unknown tool name", async () => {
    const before = await snapshot(ORDERED);
    await expect(
      db.query("select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_delete_product', $3::jsonb, 'key-x')", [
        ORDERED, VIEWER, JSON.stringify(before),
      ]),
    ).rejects.toThrow(/forbidden/);
    await expect(
      db.query("select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_update_live_product', $3::jsonb, 'key-y')", [
        ORDERED, ACTOR, JSON.stringify(before),
      ]),
    ).rejects.toThrow(/unknown_tool/);
  });

  it("reports not_found for a product that is already gone, without writing", async () => {
    const r = await db.query<{ out: any }>(
      "select public.confirm_store_product_delete($1::uuid, $2::uuid, 'store_delete_product', $3::jsonb, 'key-gone') as out",
      ["00000000-0000-4000-8000-0000000000ff", ACTOR, JSON.stringify({ id: "x" })],
    );
    expect(r.rows[0].out.outcome).toBe("not_found");
    expect(await count("select count(*)::int as n from public.store_audit_log where idempotency_key='key-gone'")).toBe(0);
  });

  it("the admin path also writes exactly one audit row carrying the verified actor", async () => {
    const extra = "00000000-0000-4000-8000-0000000000c3";
    await db.exec(`insert into public.products(id,title,product_kind,price_cents) values ('${extra}','Extra','physical',500);`);
    const r = await db.query<{ outcome: string }>(
      "select public.delete_store_product_if_unordered($1::uuid, $2::uuid) as outcome",
      [extra, ACTOR],
    );
    expect(r.rows[0].outcome).toBe("deleted");
    // The product's own insert also wrote an audit row through the trigger; only the delete row is asserted here.
    const rows = await db.query<{ actor: string; action: string }>(
      "select actor, action from public.store_audit_log where entity_id=$1 and action='store.product_delete'",
      [extra],
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].actor).toBe(ACTOR);
  });
});
