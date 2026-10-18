// @vitest-environment node
// 021 converge T068 / FR-030 — photo-row changes through confirm_store_product_images. PGlite runs the shipped
// migrations (20261017092000 for the audit envelope, 20261018100000 for the image RPC), so every assertion is about the
// SQL the authority calls. Proves: one audit row per change with the tool action and the staff actor; replay with the
// same key writes nothing; a live product never loses its last photo; a stale snapshot and a bad order are refused;
// a non-staff actor is refused; a failed audit insert rolls the photo change back.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const staff = "00000000-0000-4000-8000-000000000001";
const nobody = "00000000-0000-4000-8000-000000000009";
const LIVE = "00000000-0000-4000-8000-000000000010";
const DRAFT = "00000000-0000-4000-8000-000000000011";
const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";
const C = "00000000-0000-4000-8000-0000000000c3";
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
      is_active boolean default false, status text default 'draft', catalog_visible boolean default false, archived_at timestamptz
    );
    create table public.product_variants(id uuid primary key, product_id uuid references public.products(id) on delete cascade);
    create table public.order_items(id uuid primary key, variant_id uuid references public.product_variants(id) on delete restrict);
    create table public.product_images(id uuid primary key default gen_random_uuid(), product_id uuid references public.products(id) on delete cascade,
      url text not null, alt text, "position" integer not null default 0);
    create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null, entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
    insert into public.user_roles values ('${staff}','store_manager');
    insert into public.products(id,title,slug,product_kind,is_active,status,catalog_visible) values
      ('${LIVE}','Live jersey','live-jersey','physical',true,'published',true),
      ('${DRAFT}','Draft jersey','draft-jersey','physical',false,'draft',false);
    insert into public.product_images(id,product_id,url,alt,"position") values
      ('${A}','${LIVE}','https://ilwirsports.app/a.jpg','a',0),
      ('${B}','${LIVE}','https://ilwirsports.app/b.jpg','b',1),
      ('${C}','${DRAFT}','https://ilwirsports.app/c.jpg','c',0);
  `);
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8"));
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261018100000_store_product_images_confirm.sql"), "utf8"));
});
afterAll(async () => { await db?.close(); });

async function snapshot(productId: string) {
  return (await db.query<{ s: unknown }>("select public.product_image_snapshot($1::uuid) as s", [productId])).rows[0].s;
}
async function images(productId: string) {
  return (await db.query<{ id: string; url: string; alt: string | null; position: number }>(
    `select id, url, alt, "position" from public.product_images where product_id=$1 order by "position", id`, [productId],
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
    "select public.confirm_store_product_images($1::uuid,$2::uuid,$3::text,$4::jsonb,$5::jsonb,$6::text) as result",
    [productId, actor, action, JSON.stringify(pre), JSON.stringify(change), key],
  )).rows[0].result;
}
async function refusal(promise: Promise<unknown>) {
  try { await promise; return null; } catch (e) { return e as { message: string; code?: string }; }
}

describe.sequential("021 T068 photo-row changes write exactly one durable audit row", () => {
  it("add inserts the re-hosted photo at the end and writes one row with the tool action and actor", async () => {
    const result = await confirm(LIVE, "add", { image_url: "https://example.com/new.jpg", alt: "new", url: "https://ilwirsports.app/new.jpg" }, "key-add-1");
    expect(result.changed).toBe(true);
    const rows = await images(LIVE);
    expect(rows.map((r) => r.url).at(-1)).toBe("https://ilwirsports.app/new.jpg");
    expect(rows.at(-1)!.position).toBe(2);
    expect(await auditRows(LIVE)).toEqual([{ action: "mcp.store_manage_product_media.add", actor: staff, idempotency_key: "key-add-1" }]);
  });

  it("replaying the same key returns the original audit id and writes nothing", async () => {
    const before = await images(LIVE);
    const replay = await confirm(LIVE, "add", { image_url: "https://example.com/new.jpg", alt: "new", url: "https://ilwirsports.app/new.jpg" }, "key-add-1", staff, []);
    expect(replay.changed).toBe(false);
    expect(await images(LIVE)).toEqual(before);
    expect(await auditRows(LIVE)).toHaveLength(1);
  });

  it("set_alt changes one photo's alt and writes one row", async () => {
    const result = await confirm(LIVE, "set_alt", { image_id: A, alt: "front" }, "key-alt-1");
    expect(result.changed).toBe(true);
    expect((await images(LIVE)).find((r) => r.id === A)!.alt).toBe("front");
    expect(await auditRows(LIVE)).toHaveLength(2);
  });

  it("make_primary moves the photo to position 0 and keeps the rest in order, with one row", async () => {
    const result = await confirm(LIVE, "make_primary", { image_id: B }, "key-primary-1");
    expect(result.changed).toBe(true);
    expect((await images(LIVE)).map((r) => r.id)).toEqual([B, A, expect.any(String)]);
    expect(await auditRows(LIVE)).toHaveLength(3);
  });

  it("reorder applies the full order and writes one row", async () => {
    const now = (await images(LIVE)).map((r) => r.id);
    const order = [now[1], now[0], now[2]];
    const result = await confirm(LIVE, "reorder", { order }, "key-reorder-1");
    expect(result.changed).toBe(true);
    expect((await images(LIVE)).map((r) => r.id)).toEqual(order);
    expect(await auditRows(LIVE)).toHaveLength(4);
  });
});

describe.sequential("021 T068 refusals, guards and rollback", () => {
  it("a stale snapshot is refused and nothing changes", async () => {
    const stale = [{ id: A, url: "https://ilwirsports.app/a.jpg", alt: "old", position: 0 }];
    const err = await refusal(confirm(LIVE, "set_alt", { image_id: A, alt: "x" }, "key-stale-1", staff, stale));
    expect(err?.code).toBe("40001");
    expect(err?.message).toMatch(/stale_preview/);
  });

  it("a bad order (missing or duplicate photo) is refused", async () => {
    const now = (await images(LIVE)).map((r) => r.id);
    const missing = await refusal(confirm(LIVE, "reorder", { order: [now[0]] }, "key-badorder-1"));
    const duplicate = await refusal(confirm(LIVE, "reorder", { order: [now[0], now[0], now[1]] }, "key-badorder-2"));
    expect(missing?.message).toMatch(/bad_order/);
    expect(duplicate?.message).toMatch(/bad_order/);
  });

  it("a live product never loses its last photo", async () => {
    // LIVE has three photos here. Two removals are allowed (3 -> 2 -> 1); the third would leave a LIVE product with none.
    const [first, second, last] = (await images(LIVE)).map((r) => r.id);
    expect((await confirm(LIVE, "remove", { image_id: first }, "key-remove-1")).changed).toBe(true);
    expect((await confirm(LIVE, "remove", { image_id: second }, "key-remove-2")).changed).toBe(true);
    const err = await refusal(confirm(LIVE, "remove", { image_id: last }, "key-remove-3"));
    expect(err?.message).toMatch(/last_live_image/);
    expect((await images(LIVE)).map((r) => r.id)).toEqual([last]);
  });

  it("a draft product may lose its last photo", async () => {
    const result = await confirm(DRAFT, "remove", { image_id: C }, "key-draft-remove-1");
    expect(result.changed).toBe(true);
    expect(await images(DRAFT)).toHaveLength(0);
  });

  it("a caller without a store role is refused (negative control)", async () => {
    const err = await refusal(confirm(LIVE, "set_alt", { image_id: (await images(LIVE))[0].id, alt: "x" }, "key-denied-1", nobody));
    expect(err?.message).toMatch(/forbidden/);
    expect(await auditRows(LIVE)).not.toContainEqual(expect.objectContaining({ idempotency_key: "key-denied-1" }));
  });

  it("when the audit insert fails, the photo change is rolled back too", async () => {
    const target = (await images(LIVE))[0];
    await db.exec(`
      create function public.boom_photo_audit() returns trigger language plpgsql as $$
      begin raise exception 'audit_down'; end $$;
      create trigger boom_photo before insert on public.store_audit_log
        for each row when (new.action = 'mcp.store_manage_product_media.set_alt') execute function public.boom_photo_audit();
    `);
    const err = await refusal(confirm(LIVE, "set_alt", { image_id: target.id, alt: "rollback" }, "key-boom-1"));
    expect(err?.message).toMatch(/audit_down/);
    expect((await images(LIVE)).find((r) => r.id === target.id)!.alt).toBe(target.alt);
    await db.exec(`drop trigger boom_photo on public.store_audit_log; drop function public.boom_photo_audit();`);
  });
});
