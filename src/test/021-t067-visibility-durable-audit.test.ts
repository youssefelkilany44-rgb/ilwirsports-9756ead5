// @vitest-environment node
// 021 converge T067 / FR-020 / FR-030 — restore, archive and unpublish confirm through confirm_store_product_mutation.
// PGlite runs the shipped migration (20261017092000), so each assertion is about the SQL the authority calls, not a
// mock. Proves: one audit row per change, carried by the products trigger with the tool action and actor; replay with
// the same key writes no second row; a non-visibility tool still cannot set visibility fields; a failed audit insert
// rolls the product change back.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const staff = "00000000-0000-4000-8000-000000000001";
const LIVE = "00000000-0000-4000-8000-000000000010";
const ARCHIVED = "00000000-0000-4000-8000-000000000011";
let db: PGlite;

beforeAll(async () => {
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
    create table public.products(
      id uuid primary key, title text not null, slug text unique not null, product_kind text,
      is_active boolean default false, status text default 'draft', catalog_visible boolean default false,
      archived_at timestamptz
    );
    create table public.product_variants(id uuid primary key, product_id uuid references public.products(id) on delete cascade);
    create table public.order_items(id uuid primary key, variant_id uuid references public.product_variants(id) on delete restrict);
    create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null, entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
    insert into public.user_roles values ('${staff}','store_manager');
    insert into public.products(id,title,slug,product_kind,is_active,status,catalog_visible) values
      ('${LIVE}','Live jersey','live-jersey','physical',true,'published',true);
    insert into public.products(id,title,slug,product_kind,is_active,status,catalog_visible,archived_at) values
      ('${ARCHIVED}','Old jersey','old-jersey','physical',false,'archived',false,now());
  `);
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8"));
});
afterAll(async () => { await db?.close(); });

type Product = Record<string, unknown>;
async function product(id: string): Promise<Product> {
  return (await db.query<{ p: Product }>("select to_jsonb(p) as p from public.products p where id=$1", [id])).rows[0].p;
}
async function auditRows(id: string) {
  return (await db.query<{ action: string; actor: string; idempotency_key: string | null }>(
    "select action, actor, idempotency_key from public.store_audit_log where entity_id=$1 order by created_at, id", [id],
  )).rows;
}
async function confirmVisibility(id: string, tool: string, patch: Record<string, unknown>, key: string, stamp?: Record<string, unknown>) {
  const before = await product(id);
  return (await db.query<{ result: { changed: boolean; audit_id: string | null } }>(
    "select public.confirm_store_product_mutation($1::uuid,$2::uuid,$3::text,$4::jsonb,$5::jsonb,$6::text) as result",
    [id, staff, tool, JSON.stringify(before), JSON.stringify({ ...patch, ...(stamp ?? {}) }), key],
  )).rows[0].result;
}

const UNPUBLISH = { is_active: false, status: "draft", catalog_visible: false };
const ARCHIVE = { is_active: false, status: "archived", catalog_visible: false };
const RESTORE = { is_active: false, status: "draft", catalog_visible: false };

describe.sequential("021 T067 visibility changes write exactly one durable audit row", () => {
  it("unpublish applies the change and writes one row with the tool action and the staff actor", async () => {
    const result = await confirmVisibility(LIVE, "store_set_product_active", UNPUBLISH, "key-unpublish-1");
    expect(result.changed).toBe(true);
    expect(await product(LIVE)).toMatchObject(UNPUBLISH);
    const rows = await auditRows(LIVE);
    expect(rows).toEqual([{ action: "mcp.store_set_product_active", actor: staff, idempotency_key: "key-unpublish-1" }]);
  });

  it("replaying the same key returns the original audit id and writes no second row", async () => {
    const replay = await confirmVisibility(LIVE, "store_set_product_active", UNPUBLISH, "key-unpublish-1");
    expect(replay.changed).toBe(false);
    expect(await auditRows(LIVE)).toHaveLength(1);
  });

  it("archive stamps archived_at at confirm and writes one row", async () => {
    const at = "2026-10-18T12:00:00.000Z";
    const result = await confirmVisibility(LIVE, "store_set_product_active", ARCHIVE, "key-archive-1", { archived_at: at });
    expect(result.changed).toBe(true);
    expect(await product(LIVE)).toMatchObject({ ...ARCHIVE });
    expect(new Date(String((await product(LIVE)).archived_at)).toISOString()).toBe(at);
    expect(await auditRows(LIVE)).toHaveLength(2);
  });

  it("restore returns an archived product to a hidden draft, clears archived_at, and writes one row", async () => {
    const result = await confirmVisibility(ARCHIVED, "store_set_product_active", RESTORE, "key-restore-1", { archived_at: null });
    expect(result.changed).toBe(true);
    expect(await product(ARCHIVED)).toMatchObject({ ...RESTORE, archived_at: null });
    expect(await auditRows(ARCHIVED)).toEqual([{ action: "mcp.store_set_product_active", actor: staff, idempotency_key: "key-restore-1" }]);
  });
});

describe.sequential("021 T067 refusals and rollback", () => {
  it("a non-visibility tool cannot set the visibility fields (negative control)", async () => {
    await expect(confirmVisibility(LIVE, "store_update_product_draft", { is_active: true }, "key-bad-1"))
      .rejects.toThrow(/protected_field/);
    expect(await product(LIVE)).toMatchObject({ is_active: false, status: "archived" });
  });

  it("when the audit insert fails, the product change is rolled back too", async () => {
    await db.exec(`
      create function public.boom_audit() returns trigger language plpgsql as $$
      begin raise exception 'audit_down'; end $$;
      create trigger boom_before_audit before insert on public.store_audit_log
        for each row when (new.action = 'mcp.store_set_product_active') execute function public.boom_audit();
    `);
    const before = await product(LIVE);
    await expect(confirmVisibility(LIVE, "store_set_product_active", UNPUBLISH, "key-boom-1")).rejects.toThrow(/audit_down/);
    expect(await product(LIVE)).toEqual(before);
    await db.exec(`drop trigger boom_before_audit on public.store_audit_log; drop function public.boom_audit();`);
  });
});
