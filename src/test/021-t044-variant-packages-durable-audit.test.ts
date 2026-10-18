// @vitest-environment node
// 021 T044 / FR-029 — link and unlink through confirm_store_variant_packages. PGlite runs the shipped migrations
// (20261017092000 for the audit envelope, 20261019100000 for the packages RPC), so each assertion is about the SQL the
// authority calls. Proves: one audit row per change; replay writes nothing; a stale snapshot is refused; a foreign variant
// or package is refused; a product that requires a package cannot be unlinked; a non-staff actor is refused; a failed audit
// insert rolls the change back.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const staff = "00000000-0000-4000-8000-000000000001";
const nobody = "00000000-0000-4000-8000-000000000009";
const LOOSE = "00000000-0000-4000-8000-000000000010";
const KIT = "00000000-0000-4000-8000-000000000011";
const OTHER = "00000000-0000-4000-8000-000000000012";
const PKG_LOOSE = "00000000-0000-4000-8000-0000000000c1";
const PKG_KIT = "00000000-0000-4000-8000-0000000000c2";
const PKG_OTHER = "00000000-0000-4000-8000-0000000000c3";
const V1 = "00000000-0000-4000-8000-0000000000a1";
const V2 = "00000000-0000-4000-8000-0000000000a2";
const VK = "00000000-0000-4000-8000-0000000000a3";
const VO = "00000000-0000-4000-8000-0000000000a4";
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
      requires_package boolean not null default false
    );
    create table public.product_packages(id uuid primary key, product_id uuid references public.products(id) on delete cascade,
      code text not null, title text not null, unique (product_id, code));
    create table public.product_variants(id uuid primary key, product_id uuid references public.products(id) on delete cascade,
      package_id uuid references public.product_packages(id) on delete restrict, size text, color text);
    create table public.order_items(id uuid primary key, variant_id uuid references public.product_variants(id) on delete restrict);
    create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null, entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
    insert into public.user_roles values ('${staff}','store_manager');
    insert into public.products(id,title,slug,product_kind,is_active,status,catalog_visible,requires_package) values
      ('${LOOSE}','Loose tee','loose-tee','physical',true,'published',true,false),
      ('${KIT}','Home kit','home-kit','physical',true,'published',true,true),
      ('${OTHER}','Other tee','other-tee','physical',true,'published',true,false);
    insert into public.product_packages(id,product_id,code,title) values
      ('${PKG_LOOSE}','${LOOSE}','loose-a','Loose A'),
      ('${PKG_KIT}','${KIT}','kit-a','Kit A'),
      ('${PKG_OTHER}','${OTHER}','other-a','Other A');
    insert into public.product_variants(id,product_id,package_id,size,color) values
      ('${V1}','${LOOSE}',null,'M','black'),
      ('${V2}','${LOOSE}',null,'L','black'),
      ('${VK}','${KIT}','${PKG_KIT}','M','black'),
      ('${VO}','${OTHER}',null,'M','black');
  `);
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8"));
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261019100000_store_variant_packages_confirm.sql"), "utf8"));
});
afterAll(async () => { await db?.close(); });

async function snapshot(productId: string) {
  return (await db.query<{ s: unknown }>("select public.product_variant_package_snapshot($1::uuid) as s", [productId])).rows[0].s;
}
async function variants(productId: string) {
  return (await db.query<{ id: string; package_id: string | null }>(
    "select id, package_id from public.product_variants where product_id=$1 order by id", [productId],
  )).rows;
}
async function auditRows(productId: string) {
  return (await db.query<{ action: string; actor: string; idempotency_key: string | null }>(
    "select action, actor, idempotency_key from public.store_audit_log where entity_id=$1 order by created_at, id", [productId],
  )).rows;
}
async function confirm(productId: string, action: string, change: Record<string, unknown>, key: string, actor = staff, before?: unknown) {
  const pre = before ?? (await snapshot(productId));
  return (await db.query<{ result: { changed: boolean; audit_id: string | null } }>(
    "select public.confirm_store_variant_packages($1::uuid,$2::uuid,$3::text,$4::jsonb,$5::jsonb,$6::text) as result",
    [productId, actor, action, JSON.stringify(pre), JSON.stringify(change), key],
  )).rows[0].result;
}
async function refusal(promise: Promise<unknown>) {
  try { await promise; return null; } catch (e) { return e as { message: string; code?: string }; }
}

describe.sequential("021 T044 link and unlink write exactly one durable audit row", () => {
  it("link sets the package on the named owned variants and writes one row with the tool action and actor", async () => {
    const result = await confirm(LOOSE, "link", { variant_ids: [V1, V2], package_id: PKG_LOOSE }, "key-link-1");
    expect(result.changed).toBe(true);
    expect((await variants(LOOSE)).map((r) => r.package_id)).toEqual([PKG_LOOSE, PKG_LOOSE]);
    expect(await auditRows(LOOSE)).toEqual([{ action: "mcp.store_manage_product_packages.link", actor: staff, idempotency_key: "key-link-1" }]);
  });

  it("replaying the same key returns the original audit id and writes nothing", async () => {
    const before = await variants(LOOSE);
    const replay = await confirm(LOOSE, "link", { variant_ids: [V1, V2], package_id: PKG_LOOSE }, "key-link-1", staff, []);
    expect(replay.changed).toBe(false);
    expect(await variants(LOOSE)).toEqual(before);
    expect(await auditRows(LOOSE)).toHaveLength(1);
  });

  it("unlink clears the package on one variant on a product that does not require one, with one row", async () => {
    const result = await confirm(LOOSE, "unlink", { variant_ids: [V1] }, "key-unlink-1");
    expect(result.changed).toBe(true);
    expect((await variants(LOOSE)).find((r) => r.id === V1)!.package_id).toBeNull();
    expect(await auditRows(LOOSE)).toHaveLength(2);
  });
});

describe.sequential("021 T044 refusals, guards and rollback", () => {
  it("a stale snapshot is refused and nothing changes", async () => {
    const stale = [{ id: V1, package_id: PKG_LOOSE }];
    const err = await refusal(confirm(LOOSE, "unlink", { variant_ids: [V2] }, "key-stale-1", staff, stale));
    expect(err?.message).toMatch(/stale_preview/);
    expect((await variants(LOOSE)).find((r) => r.id === V2)!.package_id).toBe(PKG_LOOSE);
  });

  it("a variant of another product is refused as not_owned", async () => {
    const err = await refusal(confirm(LOOSE, "link", { variant_ids: [VO], package_id: PKG_LOOSE }, "key-foreign-variant"));
    expect(err?.message).toMatch(/not_owned/);
    expect((await variants(OTHER))[0].package_id).toBeNull();
  });

  it("a package of another product is refused as not_owned", async () => {
    const err = await refusal(confirm(LOOSE, "link", { variant_ids: [V1], package_id: PKG_OTHER }, "key-foreign-package"));
    expect(err?.message).toMatch(/not_owned/);
  });

  it("a product that requires a package cannot have one unlinked (negative control)", async () => {
    const err = await refusal(confirm(KIT, "unlink", { variant_ids: [VK] }, "key-requires-1"));
    expect(err?.message).toMatch(/requires_package/);
    expect((await variants(KIT))[0].package_id).toBe(PKG_KIT);
  });

  it("an empty variant list is refused", async () => {
    const err = await refusal(confirm(LOOSE, "unlink", { variant_ids: [] }, "key-empty-1"));
    expect(err?.message).toMatch(/no_variants/);
  });

  it("a caller without a store role is refused (negative control)", async () => {
    const err = await refusal(confirm(LOOSE, "unlink", { variant_ids: [V1] }, "key-denied-1", nobody));
    expect(err?.message).toMatch(/forbidden/);
    expect(await auditRows(LOOSE)).not.toContainEqual(expect.objectContaining({ idempotency_key: "key-denied-1" }));
  });

  it("when the audit insert fails, the variant change is rolled back too", async () => {
    const before = await variants(LOOSE);
    await db.exec(`
      create function public.boom_pkg_audit() returns trigger language plpgsql as $$
      begin raise exception 'audit_down'; end $$;
      create trigger boom_pkg before insert on public.store_audit_log
        for each row when (new.action = 'mcp.store_manage_product_packages.unlink') execute function public.boom_pkg_audit();
    `);
    const err = await refusal(confirm(LOOSE, "unlink", { variant_ids: [V2] }, "key-boom-1"));
    expect(err?.message).toMatch(/audit_down/);
    expect(await variants(LOOSE)).toEqual(before);
    await db.exec(`drop trigger boom_pkg on public.store_audit_log; drop function public.boom_pkg_audit();`);
  });
});
