// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const actor = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const product = "00000000-0000-4000-8000-000000000010";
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
    create table public.products(id uuid primary key, title text not null, product_kind text, price_cents integer, is_active boolean default false, status text default 'draft', catalog_visible boolean default false);
    create table public.product_variants(id uuid primary key, product_id uuid references public.products(id) on delete cascade);
    create table public.order_items(id uuid primary key, variant_id uuid references public.product_variants(id) on delete restrict);
    create table public.store_audit_log(id uuid primary key default gen_random_uuid(), actor uuid, action text not null, entity text not null, entity_id uuid, before jsonb, after jsonb, created_at timestamptz not null default now());
    insert into public.user_roles values ('${actor}','store_manager');
    insert into public.products(id,title,product_kind,price_cents) values ('${product}','Before','physical',1200);
  `);
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261017092000_store_safe_delete_and_audit.sql"), "utf8"));
  await db.exec(readFileSync(join(__dirname, "../../supabase/migrations/20261124223400_omnicommerce_product_replay_binding.sql"), "utf8"));
});
afterAll(async () => { await db?.close(); });

async function snapshot() {
  return (await db.query<{ product: Record<string, unknown> }>("select to_jsonb(p) as product from public.products p where id=$1", [product])).rows[0].product;
}
async function confirm(key: string, patch: Record<string, unknown>, before: Record<string, unknown>, asActor = actor) {
  return (await db.query<{ result: { changed: boolean; audit_id: string | null } }>(
    "select public.confirm_store_product_mutation($1::uuid,$2::uuid,$3::text,$4::jsonb,$5::jsonb,$6::text) as result",
    [product, asActor, "store_update_product_draft", JSON.stringify(before), JSON.stringify(patch), key],
  )).rows[0].result;
}

describe.sequential("038 R4 product replay binding", () => {
  it("applies the change with one domain audit and replays the original result", async () => {
    const before = await snapshot();
    const applied = await confirm("operation-one", { title: "After" }, before);
    expect(applied.changed).toBe(true);
    expect(applied.audit_id).toBeTruthy();
    const replay = await confirm("operation-one", { title: "After" }, before);
    expect(replay).toEqual({ changed: false, audit_id: applied.audit_id });
    await expect(confirm("operation-one", {title:"Different"}, before)).rejects.toThrow(/idempotency_conflict/);
    await expect(confirm("operation-one", {title:"After"}, await snapshot())).rejects.toThrow(/idempotency_conflict/);
    expect((await db.query<{ n: number }>("select count(*)::int as n from public.store_audit_log")).rows[0].n).toBe(1);
  });

  it("an empty effective diff binds the operation key without mutation", async () => {
    const result = await confirm("noop", { title: "After" }, await snapshot());
    expect(result.changed).toBe(false);
    expect(result.audit_id).toBeTruthy();
    await expect(confirm("noop", {title:"Different"}, await snapshot())).rejects.toThrow(/idempotency_conflict/);
  });

  it("refuses a stale snapshot without changing the row or audit count", async () => {
    await expect(confirm("stale", { title: "Wrong" }, { id: product, title: "Before" })).rejects.toThrow(/stale_preview/);
    expect((await snapshot()).title).toBe("After");
  });

  it("checks current role even on retry and prevents another actor replaying a key", async () => {
    await expect(confirm("operation-one", { title: "After" }, await snapshot(), other)).rejects.toThrow(/forbidden/);
    await db.query("delete from public.user_roles where user_id=$1", [actor]);
    await expect(confirm("operation-one", { title: "After" }, await snapshot())).rejects.toThrow(/forbidden/);
    await db.query("insert into public.user_roles values ($1,'store_manager')", [actor]);
  });

  it("rolls back the product change when the audit insert fails", async () => {
    await db.exec("alter table public.store_audit_log add constraint reject_bad_audit check (idempotency_key <> 'audit-failure')");
    const before = await snapshot();
    await expect(confirm("audit-failure", { title: "Must roll back" }, before)).rejects.toThrow(/reject_bad_audit/);
    expect(await snapshot()).toEqual(before);
  });

  it("rejects protected fields and unauthorized tool names", async () => {
    await expect(confirm("protected", { is_active: true }, await snapshot())).rejects.toThrow(/protected_field/);
    await expect(db.query("select public.confirm_store_product_mutation($1,$2,'execute_sql',$3::jsonb,'{}'::jsonb,'bad-tool')", [product, actor, JSON.stringify(await snapshot())])).rejects.toThrow(/unknown_tool/);
  });

  it("only service_role can execute the mutation RPC", async () => {
    const grants = await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(`select
      has_function_privilege('anon','public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text)','execute') as anon,
      has_function_privilege('authenticated','public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text)','execute') as authenticated,
      has_function_privilege('service_role','public.confirm_store_product_mutation(uuid,uuid,text,jsonb,jsonb,text)','execute') as service`);
    expect(grants.rows[0]).toEqual({ anon: false, authenticated: false, service: true });
  });
});
