/** M2 source parity and behavior; disposable PGlite only, never live SQL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261101091000_order_production_lock.sql"), "utf8");
const ACTOR = "00000000-0000-4000-8000-000000000001";
const ORDER = "00000000-0000-4000-8000-000000000002";
const ZERO = "00000000-0000-0000-0000-000000000000";
let db: PGlite;

async function asRole(role: "service_role" | "authenticated" | "anon", sql: string, params: unknown[] = []) {
  await db.exec("SET ROLE " + role);
  try { return await db.query(sql, params); } finally { await db.exec("RESET ROLE"); }
}

async function explicit(actor: string | null, locked: boolean | null, role: "service_role" | "authenticated" | "anon" = "service_role") {
  return asRole(role, "SELECT public.admin_set_order_production_lock($1::uuid,$2::uuid,$3::boolean,$4::text)", [actor, ORDER, locked, "test"]);
}

async function actorless(locked: boolean | null, role: "service_role" | "authenticated" | "anon" = "service_role") {
  return asRole(role, "SELECT public.admin_set_order_production_lock($1::uuid,$2::boolean,$3::text)", [ORDER, locked, "test"]);
}

async function state() {
  const order = (await db.query<{ production_locked_at: string | null; production_locked_by: string | null; status: string }>(
    "SELECT production_locked_at,production_locked_by,status FROM public.orders WHERE id=$1", [ORDER],
  )).rows[0];
  const audit = (await db.query<{ actor_id: string; action: string; resource_id: string; metadata: { locked: boolean } }>(
    "SELECT actor_id,action,resource_id,metadata FROM public.admin_audit_log ORDER BY id",
  )).rows;
  return { order, audit };
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec([
    "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;",
    "CREATE SCHEMA auth;",
    "CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
    "CREATE TYPE public.order_status AS ENUM ('pending','paid','cancelled');",
    "CREATE TABLE public.orders(id uuid PRIMARY KEY,status public.order_status NOT NULL,updated_at timestamptz DEFAULT now());",
    "CREATE TABLE public.admin_audit_log(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id uuid NOT NULL,action text,resource_type text,resource_id text,metadata jsonb);",
  ].join("\n"));
  await db.exec(migration);
}, 30000);

beforeEach(async () => {
  await db.exec("DELETE FROM public.admin_audit_log; DELETE FROM public.orders; SELECT set_config('request.jwt.claim.sub','',false)");
  await db.query("INSERT INTO public.orders(id,status) VALUES ($1,'paid')", [ORDER]);
});
afterAll(async () => { await db?.close(); });

describe("M2 exact-source parity", () => {
  it("matches the verified M2 source SHA-256", () => {
    expect(createHash("sha256").update(migration, "utf8").digest("hex"))
      .toBe("6104d3c4f4eebfe147700a524a1dc188487a7dd24ae35a1744a55813e17dc852");
  });

  it("locks and unlocks paid orders with the genuine actor and atomic audits", async () => {
    await explicit(ACTOR, true);
    let current = await state();
    expect(current.order.production_locked_at).not.toBeNull();
    expect(current.order.production_locked_by).toBe(ACTOR);
    expect(current.audit).toMatchObject([{ actor_id: ACTOR, action: "order.production_lock", resource_id: ORDER, metadata: { locked: true } }]);
    await explicit(ACTOR, false);
    current = await state();
    expect(current.order.production_locked_at).toBeNull();
    expect(current.order.production_locked_by).toBeNull();
    expect(current.audit).toMatchObject([{ actor_id: ACTOR }, { actor_id: ACTOR, action: "order.production_unlock", metadata: { locked: false } }]);
  });

  it("rejects unpaid and stale transitions without audit", async () => {
    await db.query("UPDATE public.orders SET status='pending' WHERE id=$1", [ORDER]);
    await expect(explicit(ACTOR, true)).rejects.toThrow(/order_lock_conflict/);
    await db.query("UPDATE public.orders SET status='paid' WHERE id=$1", [ORDER]);
    await explicit(ACTOR, true);
    await expect(explicit(ACTOR, true)).rejects.toThrow(/order_lock_conflict/);
    expect((await state()).audit).toHaveLength(1);
  });

  it.each([["null", null], ["zero UUID", ZERO]])("rejects a %s explicit actor with no changes", async (_name, actor) => {
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [ACTOR]);
    await expect(explicit(actor, true)).rejects.toThrow(/ACTOR_REQUIRED/);
    const current = await state();
    expect(current.order.production_locked_at).toBeNull();
    expect(current.audit).toHaveLength(0);
  });

  it("rejects null locked instead of unlocking", async () => {
    await explicit(ACTOR, true);
    await expect(explicit(ACTOR, null)).rejects.toThrow(/LOCKED_REQUIRED/);
    const current = await state();
    expect(current.order.production_locked_at).not.toBeNull();
    expect(current.order.production_locked_by).toBe(ACTOR);
    expect(current.audit).toHaveLength(1);
  });

  it("requires an actual auth.uid for the actorless service overload", async () => {
    await expect(actorless(true)).rejects.toThrow(/ACTOR_REQUIRED/);
    expect((await state()).audit).toHaveLength(0);
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [ACTOR]);
    await actorless(true);
    expect((await state()).audit).toMatchObject([{ actor_id: ACTOR, action: "order.production_lock" }]);
  });

  it("rolls back the order update if audit insertion fails", async () => {
    await db.exec("CREATE FUNCTION public.test_m2_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected_audit_failure'; END $$; CREATE TRIGGER test_m2_audit_failure BEFORE INSERT ON public.admin_audit_log FOR EACH ROW EXECUTE FUNCTION public.test_m2_audit_failure()");
    try { await expect(explicit(ACTOR, true)).rejects.toThrow(/injected_audit_failure/); }
    finally { await db.exec("DROP TRIGGER test_m2_audit_failure ON public.admin_audit_log; DROP FUNCTION public.test_m2_audit_failure()"); }
    const current = await state();
    expect(current.order.production_locked_at).toBeNull();
    expect(current.order.production_locked_by).toBeNull();
    expect(current.audit).toHaveLength(0);
  });

  it("denies both overloads to clients and grants service execution only", async () => {
    await expect(explicit(ACTOR, true, "authenticated")).rejects.toThrow(/permission denied/i);
    await expect(actorless(true, "anon")).rejects.toThrow(/permission denied/i);
    for (const signature of ["public.admin_set_order_production_lock(uuid,uuid,boolean,text)", "public.admin_set_order_production_lock(uuid,boolean,text)"]) {
      const result = await db.query<{ anon: boolean; authenticated: boolean; service: boolean }>(
        "SELECT has_function_privilege('anon',$1,'EXECUTE') AS anon,has_function_privilege('authenticated',$1,'EXECUTE') AS authenticated,has_function_privilege('service_role',$1,'EXECUTE') AS service", [signature],
      );
      expect(result.rows[0]).toEqual({ anon: false, authenticated: false, service: true });
    }
    expect((await state()).audit).toHaveLength(0);
  });
});
