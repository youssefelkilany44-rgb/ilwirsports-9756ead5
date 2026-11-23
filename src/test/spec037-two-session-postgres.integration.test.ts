/**
 * Spec037 Agent1 / A17: target REAL PostgreSQL two-session MVCC acceptance.
 *
 * Intentionally DISABLED unless both environment variables below are set.
 * The connection is restricted to the owner's LOCAL DISPOSABLE fixture:
 * 127.0.0.1:55437/ilwir_spec037_agent1_disposable
 *
 * The test creates exactly one private schema, never touches public money
 * tables, and drops only the schema it proved absent on entry. No live SQL,
 * provider calls, stock changes, or public schema migrations. It runs the
 * same function body as the proposed migration with ONLY public. replaced
 * by its private schema; ACL/RLS acceptance remains a separate target gate.
 *
 * When the fixture is unavailable, a skipped suite is NOT concurrency proof.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.SPEC037_AGENT1_TEST_DATABASE_URL;
const ENABLED = Boolean(URL && process.env.SPEC037_AGENT1_TEST_ALLOW_DISPOSABLE === "YES");
const SCHEMA = "spec037_a1_money_isolation";
const FROM = "2026-11-01T00:00:00Z";
const TO = "2026-12-01T00:00:00Z";
const ORDER = "00000000-0000-4000-8000-000000000037";
const PAYMENT = "00000000-0000-4000-8000-000000000038";
const ITEM = "00000000-0000-4000-8000-000000000039";
const VARIANT = "00000000-0000-4000-8000-000000000040";
const PRODUCT = "00000000-0000-4000-8000-000000000041";
const REFUND = "00000000-0000-4000-8000-000000000042";
const ENTITLEMENT = "00000000-0000-4000-8000-000000000043";

if (!ENABLED) {
  console.warn("[spec037-a1-real-postgres] SKIP: no owner-approved local disposable two-session PostgreSQL connection; PGlite is not a substitute.");
}
function signal() {
  let wake!: () => void;
  const promise = new Promise<void>((resolveSignal) => { wake = resolveSignal; });
  return { promise, wake: () => wake() };
}
type Snap = {
  version: number;
  complete: boolean;
  statement_at: string;
  rows: Array<{
    id: string;
    status: string;
    payment_count: number;
    order_item_count: number;
    entitlement_count: number;
    payment_rows: Array<{ id: string; status: string }>;
    refund_rows: Array<{ status: string; amount_cents: number }>;
  }>;
};

describe.skipIf(!ENABLED)("Spec037 A17 target PostgreSQL two-session snapshot acceptance", () => {
  let admin: ReturnType<typeof postgres>;
  let reader: ReturnType<typeof postgres>;
  let writer: ReturnType<typeof postgres>;
  let ownsSchema = false;
  const createdRoles: string[] = [];

  async function snapshot(): Promise<Snap> {
    const rows = await reader.unsafe(
      "SELECT " + SCHEMA + ".store_merchandise_sales_snapshot_v1($1::timestamptz,$2::timestamptz) AS snap",
      [FROM, TO],
    );
    return rows[0].snap as Snap;
  }

  beforeAll(async () => {
    if (!URL) throw new Error("SPEC037_AGENT1_TEST_DATABASE_URL is required");
    const connection = new globalThis.URL(URL);
    const dbName = decodeURIComponent(connection.pathname.replace(/^\//, ""));
    if (connection.hostname !== "127.0.0.1" || connection.port !== "55437" ||
        dbName !== "ilwir_spec037_agent1_disposable") {
      throw new Error("Refusing database writes: test is restricted to local 127.0.0.1:55437/ilwir_spec037_agent1_disposable");
    }
    admin = postgres(URL, { max: 1, prepare: false });
    reader = postgres(URL, { max: 1, prepare: false });
    writer = postgres(URL, { max: 1, prepare: false });
    const connected = await admin.unsafe("SELECT current_database() AS db");
    if (connected[0]?.db !== dbName) throw new Error("Wrong disposable PostgreSQL database; no changes allowed");
    const existing = await admin.unsafe("SELECT to_regnamespace($1)::text AS schema_name", [SCHEMA]);
    if (existing[0]?.schema_name) throw new Error("Refusing to overwrite an existing target test schema");
    await admin.unsafe("CREATE SCHEMA " + SCHEMA);
    ownsSchema = true;

    const ddl = [
      "CREATE TABLE " + SCHEMA + ".orders (id uuid PRIMARY KEY, created_at timestamptz NOT NULL, status text NOT NULL, total_cents integer NOT NULL, subtotal_cents integer NOT NULL DEFAULT 0, shipping_cents integer NOT NULL DEFAULT 0, currency text NOT NULL, payment_mode text)",
      "CREATE TABLE " + SCHEMA + ".product_variants (id uuid PRIMARY KEY, product_id uuid NOT NULL)",
      "CREATE TABLE " + SCHEMA + ".order_items (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES " + SCHEMA + ".orders(id), variant_id uuid NULL, product_title text NOT NULL, quantity integer NOT NULL, unit_price_cents integer NOT NULL)",
      "CREATE TABLE " + SCHEMA + ".order_entitlements (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES " + SCHEMA + ".orders(id), kind text NOT NULL)",
      "CREATE TABLE " + SCHEMA + ".payments (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES " + SCHEMA + ".orders(id), status text NOT NULL, amount_cents integer NOT NULL, currency text NOT NULL, provider text NOT NULL, provider_ref text, created_at timestamptz NOT NULL DEFAULT now())",
      "CREATE TABLE " + SCHEMA + ".refund_requests (id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES " + SCHEMA + ".orders(id), payment_id uuid NULL REFERENCES " + SCHEMA + ".payments(id), rail_id text NOT NULL DEFAULT 'hitpay-online', status text NOT NULL, amount_cents integer NOT NULL, provider_ref text)",
    ];
    for (const statement of ddl) await admin.unsafe(statement);

    const migration = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261123130000_spec037_atomic_store_sales_snapshot.sql"), "utf8",
    );
    const marker = "-- PostgreSQL CREATE OR REPLACE preserves an existing function's proacl.";
    const markerAt = migration.indexOf(marker);
    if (markerAt < 0) throw new Error("Migration ACL marker absent: refusing substituted DDL");
    const isolatedMigration = migration.replaceAll("public.", SCHEMA + ".");
    if (!isolatedMigration.includes("CREATE OR REPLACE FUNCTION " + SCHEMA + ".store_merchandise_sales_snapshot_v1")) {
      throw new Error("Unexpected migration source; no SQL invoked");
    }
    // Create only disposable role names that the exact target migration uses.
    // Refuse pre-existing roles: never hijack or drop a real shared role.
    const roles = ["anon", "authenticated", "service_role"];
    const existingRoles = await admin.unsafe(
      "SELECT rolname FROM pg_roles WHERE rolname = ANY($1::text[])", [roles],
    );
    if (existingRoles.length > 0) throw new Error("Refusing existing database roles");
    for (const role of roles) {
      await admin.unsafe("CREATE ROLE " + role + " NOLOGIN" + (role === "service_role" ? " BYPASSRLS" : ""));
      createdRoles.push(role);
    }
    await admin.unsafe("GRANT USAGE ON SCHEMA " + SCHEMA + " TO anon, authenticated, service_role");
    await admin.unsafe("GRANT SELECT ON ALL TABLES IN SCHEMA " + SCHEMA + " TO service_role");
    // Negative control: a prior implementation can have an arbitrary
    // nonstandard EXECUTE grantee. CREATE OR REPLACE retains ACLs by default.
    // The canonical migration must remove this grant, not just PUBLIC/anon.
    const staleExecutor = "spec037_a1_stale_executor";
    const delegatedExecutor = "spec037_a1_delegated_executor";
    for (const role of [staleExecutor, delegatedExecutor, '"PUBLIC"']) {
      await admin.unsafe("CREATE ROLE " + role + " NOLOGIN");
      createdRoles.push(role);
    }
    const fn = SCHEMA + ".store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)";
    await admin.unsafe(
      "CREATE FUNCTION " + fn +
      " RETURNS jsonb LANGUAGE sql AS $old$ SELECT '{}'::jsonb $old$",
    );
    await admin.unsafe("GRANT USAGE ON SCHEMA " + SCHEMA + " TO " + staleExecutor);
    await admin.unsafe("GRANT EXECUTE ON FUNCTION " + fn + " TO " + staleExecutor + " WITH GRANT OPTION");
    await admin.begin(async (tx) => {
      await tx.unsafe("SET LOCAL ROLE " + staleExecutor);
      await tx.unsafe("GRANT EXECUTE ON FUNCTION " + fn + " TO " + delegatedExecutor);
    });
    // Real quoted role "PUBLIC" is a different OID from the pseudo-grantee
    // PUBLIC. Name-based ACL cleanup must never confuse the two.
    await admin.unsafe('GRANT EXECUTE ON FUNCTION ' + fn + ' TO "PUBLIC"');
    // Exercise the same source function and its exact REVOKE/GRANT ACL,
    // substituting only the isolated schema for public.
    await admin.unsafe(isolatedMigration);
    await admin.unsafe("INSERT INTO " + SCHEMA + ".orders(id,created_at,status,total_cents,subtotal_cents,shipping_cents,currency,payment_mode) VALUES ($1,'2026-11-20T03:00:00Z','pending',2500,2000,500,'MYR','live')", [ORDER]);
    await admin.unsafe("INSERT INTO " + SCHEMA + ".product_variants(id,product_id) VALUES ($1,$2)", [VARIANT,PRODUCT]);
    await admin.unsafe("INSERT INTO " + SCHEMA + ".order_items(id,order_id,variant_id,product_title,quantity,unit_price_cents) VALUES ($1,$2,$3,'Jersey',1,2000)", [ITEM,ORDER,VARIANT]);
  }, 45_000);

  afterAll(async () => {
    try {
      if (ownsSchema && admin) {
        await admin.unsafe("DROP SCHEMA " + SCHEMA + " CASCADE");
      }
      for (const role of createdRoles.reverse()) {
        await admin.unsafe("DROP ROLE " + role);
      }
    } finally {
      await Promise.all([writer, reader, admin].filter(Boolean).map((client) => client.end({ timeout: 3 })));
    }
  });

  it("never reads paid status with an uncommitted capture or a capture with pending status", async () => {
    const entered = signal();
    const release = signal();
    const job = writer.begin(async (tx) => {
      await tx.unsafe("INSERT INTO " + SCHEMA + ".payments(id,order_id,status,amount_cents,currency,provider,provider_ref) VALUES ($1,$2,'succeeded',2500,'MYR','hitpay','hp_agent1_disposable')", [PAYMENT,ORDER]);
      await tx.unsafe("UPDATE " + SCHEMA + ".orders SET status='paid' WHERE id=$1", [ORDER]);
      entered.wake();
      await release.promise;
    });
    try {
      await Promise.race([entered.promise, job]);
      const whileUncommitted = await snapshot();
      const old = whileUncommitted.rows.find((row) => row.id === ORDER);
      expect(old).toMatchObject({ status:"pending",payment_count:0,entitlement_count:0 });
    } finally {
      release.wake();
    }
    await job;
    const after = await snapshot();
    expect(after.rows.find((row) => row.id === ORDER)).toMatchObject({
      status:"paid",payment_count:1,payment_rows:[{id:PAYMENT,status:"succeeded"}],
    });
  }, 45_000);

  it("does not show a hybrid full-refund status and receipts during a concurrent refund transaction", async () => {
    const entered = signal();
    const release = signal();
    const job = writer.begin(async (tx) => {
      await tx.unsafe("INSERT INTO " + SCHEMA + ".refund_requests(id,order_id,payment_id,rail_id,status,amount_cents,provider_ref) VALUES ($1,$2,$3,'hitpay-online','refunded',2500,'rf_agent1_disposable')", [REFUND,ORDER,PAYMENT]);
      await tx.unsafe("UPDATE " + SCHEMA + ".payments SET status='refunded' WHERE id=$1", [PAYMENT]);
      await tx.unsafe("UPDATE " + SCHEMA + ".orders SET status='refunded' WHERE id=$1", [ORDER]);
      entered.wake();
      await release.promise;
    });
    try {
      await Promise.race([entered.promise, job]);
      const before = await snapshot();
      expect(before.rows.find((row) => row.id === ORDER)).toMatchObject({
        status:"paid",payment_rows:[{status:"succeeded"}],refund_rows:[],
      });
    } finally { release.wake(); }
    await job;
    const after = await snapshot();
    expect(after.rows.find((row) => row.id === ORDER)).toMatchObject({
      status:"refunded",payment_rows:[{status:"refunded"}],
      refund_rows:[{status:"refunded",amount_cents:2500}],
    });
  }, 45_000);

  it("observes either both changed physical lines and an entitlement, or neither", async () => {
    const entered = signal();
    const release = signal();
    const job = writer.begin(async (tx) => {
      await tx.unsafe("INSERT INTO " + SCHEMA + ".order_entitlements(id,order_id,kind) VALUES ($1,$2,'flex_entry')", [ENTITLEMENT,ORDER]);
      await tx.unsafe("INSERT INTO " + SCHEMA + ".order_items(id,order_id,variant_id,product_title,quantity,unit_price_cents) VALUES ($1,$2,$3,'Socks',1,100)", ["00000000-0000-4000-8000-000000000044",ORDER,VARIANT]);
      entered.wake();
      await release.promise;
    });
    try {
      await Promise.race([entered.promise, job]);
      expect((await snapshot()).rows.find((row) => row.id === ORDER)).toMatchObject({
        entitlement_count:0,order_item_count:1,
      });
    } finally { release.wake(); }
    await job;
    expect((await snapshot()).rows.find((row) => row.id === ORDER)).toMatchObject({
      entitlement_count:1,order_item_count:2,
    });
  }, 45_000);

  it("never combines a committed cancellation with uncommitted line removal", async () => {
    const cancelledOrder = "00000000-0000-4000-8000-000000000045";
    const cancelledItem = "00000000-0000-4000-8000-000000000046";
    await admin.unsafe(
      "INSERT INTO " + SCHEMA + ".orders(id,created_at,status,total_cents,subtotal_cents,shipping_cents,currency,payment_mode) VALUES ($1,'2026-11-21T03:00:00Z','pending',100,100,0,'MYR','live')",
      [cancelledOrder],
    );
    await admin.unsafe(
      "INSERT INTO " + SCHEMA + ".order_items(id,order_id,variant_id,product_title,quantity,unit_price_cents) VALUES ($1,$2,$3,'Test socks',1,100)",
      [cancelledItem, cancelledOrder, VARIANT],
    );
    const entered = signal();
    const release = signal();
    const job = writer.begin(async (tx) => {
      await tx.unsafe("DELETE FROM " + SCHEMA + ".order_items WHERE order_id=$1", [cancelledOrder]);
      await tx.unsafe("UPDATE " + SCHEMA + ".orders SET status='cancelled' WHERE id=$1", [cancelledOrder]);
      entered.wake();
      await release.promise;
    });
    try {
      await Promise.race([entered.promise, job]);
      expect((await snapshot()).rows.find((row) => row.id === cancelledOrder)).toMatchObject({
        status:"pending",order_item_count:1,
      });
    } finally { release.wake(); }
    await job;
    expect((await snapshot()).rows.find((row) => row.id === cancelledOrder)).toMatchObject({
      status:"cancelled",order_item_count:0,
    });
  }, 45_000);

  it("executes the exact migration with staff-only function ACL", async () => {
    const fn = SCHEMA + ".store_merchandise_sales_snapshot_v1(timestamptz,timestamptz)";
    const acl = await admin.unsafe(
      "SELECT has_function_privilege('anon',$1,'EXECUTE') AS anonymous, " +
      "has_function_privilege('authenticated',$1,'EXECUTE') AS signed_in, " +
      "has_function_privilege('spec037_a1_stale_executor',$1,'EXECUTE') AS stale, " +
      "has_function_privilege('spec037_a1_delegated_executor',$1,'EXECUTE') AS delegated, " +
      "NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc f " +
        "CROSS JOIN LATERAL pg_catalog.aclexplode(f.proacl) a " +
        "WHERE f.oid=$1::regprocedure AND a.grantee=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname='PUBLIC') " +
        "AND a.privilege_type='EXECUTE') AS named_public_removed, " +
      "has_function_privilege('service_role',$1,'EXECUTE') AS privileged",
      [fn],
    );
    expect(acl[0]).toMatchObject({ anonymous:false, signed_in:false, stale:false, delegated:false, named_public_removed:true, privileged:true });
    const staffSnapshot = await reader.begin(async (tx) => {
      await tx.unsafe("SET LOCAL ROLE service_role");
      const result = await tx.unsafe(
        "SELECT " + SCHEMA + ".store_merchandise_sales_snapshot_v1($1::timestamptz,$2::timestamptz) AS snap",
        [FROM, TO],
      );
      return result[0].snap as Snap;
    });
    expect(staffSnapshot.complete).toBe(true);
    expect(staffSnapshot.rows.find((row) => row.id === ORDER)?.payment_count).toBe(1);
  }, 45_000);

  it("fails closed when an invoker sees RLS-clipped refund receipts", async () => {
    const limited = "spec037_a1_disposable_limited";
    await admin.unsafe("CREATE ROLE " + limited + " NOLOGIN");
    createdRoles.push(limited);
    await admin.unsafe("GRANT USAGE ON SCHEMA " + SCHEMA + " TO " + limited);
    await admin.unsafe("GRANT SELECT ON ALL TABLES IN SCHEMA " + SCHEMA + " TO " + limited);
    await admin.unsafe(
      "GRANT EXECUTE ON FUNCTION " + SCHEMA +
      ".store_merchandise_sales_snapshot_v1(timestamptz,timestamptz) TO " + limited,
    );
    await admin.unsafe("ALTER TABLE " + SCHEMA + ".refund_requests ENABLE ROW LEVEL SECURITY");
    try {
      await expect(reader.begin(async (tx) => {
        await tx.unsafe("SET LOCAL ROLE " + limited);
        await tx.unsafe(
          "SELECT " + SCHEMA + ".store_merchandise_sales_snapshot_v1($1::timestamptz,$2::timestamptz)",
          [FROM, TO],
        );
      })).rejects.toThrow(/row.level security|query would be affected/i);
    } finally {
      await admin.unsafe("ALTER TABLE " + SCHEMA + ".refund_requests DISABLE ROW LEVEL SECURITY");
    }
  }, 45_000);

  it("reports incomplete instead of publishing 5001-parent partial totals", async () => {
    await admin.unsafe(
      "INSERT INTO " + SCHEMA +
      ".orders(id,created_at,status,total_cents,subtotal_cents,shipping_cents,currency,payment_mode) " +
      "SELECT ('00000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid," +
      "'2026-11-22T00:00:00Z','pending',100,100,0,'MYR','live' " +
      "FROM generate_series(1000,6000) g",
    );
    const capped = await snapshot();
    expect(capped.complete).toBe(false);
    expect(capped.rows).toEqual([]);
  }, 45_000);
});
