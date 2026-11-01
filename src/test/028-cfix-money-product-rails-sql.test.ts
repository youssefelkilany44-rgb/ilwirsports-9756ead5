// @vitest-environment node
// Local single-connection evidence only. The real products audit trigger is loaded
// from its migration so the service-role caller's actor and action are exercised.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync } from "node:fs";

const actor = "11111111-1111-4111-8111-111111111111";
const manager = "22222222-2222-4222-8222-222222222222";
const superAdmin = "33333333-3333-4333-8333-333333333333";
const stranger = "44444444-4444-4444-8444-444444444444";
const product = "55555555-5555-4555-8555-555555555555";
const variant = "66666666-6666-4666-8666-666666666666";
const oldRails = { hitpay: true, whatsapp: true, duitnow: true };
const nextRails = { hitpay: true, whatsapp: false, duitnow: true };
const allOff = { hitpay: false, whatsapp: false, duitnow: false };
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','store_manager','moderator','user');
    CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
      SELECT ($1 = '${actor}'::uuid AND $2 = 'admin')
        OR ($1 = '${superAdmin}'::uuid AND $2 IN ('admin', 'super_admin'))
        OR ($1 = '${manager}'::uuid AND $2 = 'store_manager')
        OR ($1 = '${stranger}'::uuid AND $2 = 'moderator')
    $$;
    CREATE TABLE public.products (
      id uuid PRIMARY KEY, product_kind text NOT NULL, price_cents integer NOT NULL,
      is_active boolean NOT NULL, payment_rails jsonb NOT NULL
    );
    CREATE TABLE public.product_variants (
      id uuid PRIMARY KEY, product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
      price_cents integer
    );
    CREATE TABLE public.store_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid, action text NOT NULL,
      entity text NOT NULL, entity_id uuid, before jsonb, after jsonb,
      created_at timestamptz NOT NULL DEFAULT now(), idempotency_key text UNIQUE
    );
  `);
  const source = readFileSync("supabase/migrations/20261017092000_store_safe_delete_and_audit.sql", "utf8");
  const start = source.indexOf("create or replace function public.log_store_change()");
  const end = source.indexOf("create or replace function public.confirm_store_product_mutation(", start);
  if (start < 0 || end < 0) throw new Error("Products audit trigger definition missing");
  await db.exec(source.slice(start, end));
  const migration = "supabase/migrations/20261101102500_store_product_rails_audit_atomic.sql";
  if (existsSync(migration)) await db.exec(readFileSync(migration, "utf8"));
});

beforeEach(async () => {
  await db.exec("RESET ROLE; DELETE FROM public.products; DELETE FROM public.store_audit_log");
  await db.query("INSERT INTO public.products VALUES ($1,'physical',1000,true,$2::jsonb)", [product, JSON.stringify(oldRails)]);
  await db.exec("DELETE FROM public.store_audit_log");
});

afterAll(async () => { await db?.close(); });

async function applyRails(user: string, rails: unknown, id = product) {
  return db.query("SELECT public.admin_set_product_payment_rails_atomic($1,$2,$3::jsonb) AS result", [user, id, JSON.stringify(rails)]);
}

describe.sequential("audited product rail authority", () => {
  it.each([["admin", actor], ["super admin", superAdmin], ["store manager", manager]])(
    "writes one correctly attributed required audit as %s", async (_role, user) => {
      await applyRails(user, nextRails);
      const productRow = await db.query<{ payment_rails: unknown }>("SELECT payment_rails FROM public.products WHERE id=$1", [product]);
      expect(productRow.rows[0].payment_rails).toEqual(nextRails);
      const audit = await db.query<{ actor: string; action: string; entity_id: string; before: { payment_rails: unknown }; after: { payment_rails: unknown } }>(
        "SELECT actor, action, entity_id, before, after FROM public.store_audit_log",
      );
      expect(audit.rows).toHaveLength(1);
      expect(audit.rows[0]).toMatchObject({ actor: user, action: "store.product_payment_rails_updated", entity_id: product,
        before: { payment_rails: oldRails }, after: { payment_rails: nextRails } });
    },
  );

  it("rolls back the rail update when the audit trigger cannot write", async () => {
    await db.exec(`CREATE FUNCTION public.fail_store_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'store audit down'; END $$;
      CREATE TRIGGER fail_store_audit BEFORE INSERT ON public.store_audit_log FOR EACH ROW EXECUTE FUNCTION public.fail_store_audit()`);
    try {
      await expect(applyRails(actor, nextRails)).rejects.toThrow(/store audit down/i);
      const row = await db.query<{ payment_rails: unknown }>("SELECT payment_rails FROM public.products WHERE id=$1", [product]);
      expect(row.rows[0].payment_rails).toEqual(oldRails);
    } finally {
      await db.exec("DROP TRIGGER fail_store_audit ON public.store_audit_log; DROP FUNCTION public.fail_store_audit()");
    }
  });

  it("fails closed if the authoritative products audit trigger is missing", async () => {
    await db.exec("ALTER TABLE public.products DISABLE TRIGGER audit_products");
    try {
      await expect(applyRails(actor, nextRails)).rejects.toThrow(/audit_missing/i);
      const row = await db.query<{ payment_rails: unknown }>("SELECT payment_rails FROM public.products WHERE id=$1", [product]);
      expect(row.rows[0].payment_rails).toEqual(oldRails);
    } finally { await db.exec("ALTER TABLE public.products ENABLE TRIGGER audit_products"); }
  });

  it("refuses a moderator and missing products without broadening the staff boundary", async () => {
    await expect(applyRails(stranger, nextRails)).rejects.toThrow(/staff|required|forbidden/i);
    await expect(applyRails(actor, nextRails, stranger)).rejects.toThrow(/not_found/i);
    expect((await db.query("SELECT * FROM public.store_audit_log")).rows).toHaveLength(0);
  });

  it.each([
    ["missing key", { hitpay: true, whatsapp: true }],
    ["non-boolean", { hitpay: "true", whatsapp: false, duitnow: true }],
    ["extra key", { ...nextRails, extra: true }],
    ["all rails off for an active paid product", { hitpay: false, whatsapp: false, duitnow: false }],
  ])("rejects %s before updating or auditing", async (_reason, rails) => {
    await expect(applyRails(actor, rails)).rejects.toThrow();
    const row = await db.query<{ payment_rails: unknown }>("SELECT payment_rails FROM public.products WHERE id=$1", [product]);
    expect(row.rows[0].payment_rails).toEqual(oldRails);
    expect((await db.query("SELECT * FROM public.store_audit_log")).rows).toHaveLength(0);
  });

  it("preserves HitPay-only enforcement for power-ups", async () => {
    await db.exec("UPDATE public.products SET product_kind='power_up'; DELETE FROM public.store_audit_log");
    await expect(applyRails(actor, nextRails)).rejects.toThrow(/rail_not_allowed_for_domain/i);
    await expect(applyRails(actor, { hitpay: true, whatsapp: false, duitnow: false })).resolves.toBeTruthy();
  });

  it("refuses to disable all rails when a zero-price parent has a paid variant", async () => {
    await db.query("UPDATE public.products SET price_cents=0 WHERE id=$1", [product]);
    await db.query("INSERT INTO public.product_variants VALUES ($1,$2,500)", [variant, product]);
    await db.exec("DELETE FROM public.store_audit_log");
    await expect(applyRails(actor, allOff)).rejects.toThrow(/product_needs_a_rail/i);
    const row = await db.query<{ payment_rails: unknown }>("SELECT payment_rails FROM public.products WHERE id=$1", [product]);
    expect(row.rows[0].payment_rails).toEqual(oldRails);
    expect((await db.query("SELECT * FROM public.store_audit_log")).rows).toHaveLength(0);
    await expect(applyRails(actor, nextRails)).resolves.toBeTruthy();
  });

  it("allows all rails off for an active product with only free or null-price variants", async () => {
    await db.query("UPDATE public.products SET price_cents=0 WHERE id=$1", [product]);
    await db.query("INSERT INTO public.product_variants VALUES ($1,$2,0),($3,$2,NULL)", [variant, product, stranger]);
    await expect(applyRails(actor, allOff)).resolves.toBeTruthy();
  });

  it("prevents direct product edits or later activation from bypassing paid-variant rail enforcement", async () => {
    await db.query("UPDATE public.products SET price_cents=0 WHERE id=$1", [product]);
    await db.query("INSERT INTO public.product_variants VALUES ($1,$2,500)", [variant, product]);
    await expect(db.query("UPDATE public.products SET payment_rails=$2::jsonb WHERE id=$1", [product, JSON.stringify(allOff)])).rejects.toThrow(/product_needs_a_rail/i);
    await db.query("UPDATE public.products SET is_active=false, payment_rails=$2::jsonb WHERE id=$1", [product, JSON.stringify(allOff)]);
    await expect(db.query("UPDATE public.products SET is_active=true WHERE id=$1", [product])).rejects.toThrow(/product_needs_a_rail/i);
  });

  it("prevents a paid variant being inserted or repriced after rails were disabled", async () => {
    await db.query("UPDATE public.products SET price_cents=0, payment_rails=$2::jsonb WHERE id=$1", [product, JSON.stringify(allOff)]);
    await expect(db.query("INSERT INTO public.product_variants VALUES ($1,$2,500)", [variant, product])).rejects.toThrow(/product_needs_a_rail/i);
    await db.query("INSERT INTO public.product_variants VALUES ($1,$2,0)", [variant, product]);
    await expect(db.query("UPDATE public.product_variants SET price_cents=500 WHERE id=$1", [variant])).rejects.toThrow(/product_needs_a_rail/i);
    await applyRails(actor, nextRails);
    await expect(db.query("UPDATE public.product_variants SET price_cents=500 WHERE id=$1", [variant])).resolves.toBeTruthy();
  });

  it("prevents raising the parent price after all rails were disabled", async () => {
    await db.query("UPDATE public.products SET price_cents=0, payment_rails=$2::jsonb WHERE id=$1", [product, JSON.stringify(allOff)]);
    await expect(db.query("UPDATE public.products SET price_cents=500 WHERE id=$1", [product])).rejects.toThrow(/product_needs_a_rail/i);
  });

  it("prevents creating an active paid parent with every rail disabled", async () => {
    await expect(db.query("INSERT INTO public.products VALUES ($1,'physical',500,true,$2::jsonb)", [stranger, JSON.stringify(allOff)])).rejects.toThrow(/product_needs_a_rail/i);
  });

  it("permits a paid variant and all rails off while its product is still an inactive draft", async () => {
    await db.query("UPDATE public.products SET is_active=false, price_cents=0 WHERE id=$1", [product]);
    await db.query("INSERT INTO public.product_variants VALUES ($1,$2,500)", [variant, product]);
    await expect(applyRails(actor, allOff)).resolves.toBeTruthy();
  });

  it("uses a non-waiting parent row lock when checking variant writes", async () => {
    const result = await db.query<{ definition: string }>(
      "SELECT pg_get_functiondef('public.guard_paid_variant_rails()'::regprocedure) AS definition",
    );
    expect(result.rows[0].definition).toMatch(/FOR\s+UPDATE\s+NOWAIT/i);
  });

  it("returns a retryable error and rolls back a variant update when the parent lock is unavailable", async () => {
    await db.query("INSERT INTO public.product_variants VALUES ($1,$2,0)", [variant, product]);
    // Inject the lock-not-available SQLSTATE into the real trigger's parent read;
    // this exercises error handling but is not a two-connection lock test.
    await db.exec(`
      ALTER TABLE public.products RENAME TO products_lock_test;
      CREATE FUNCTION public.raise_parent_lock_unavailable() RETURNS boolean LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'simulated parent lock conflict' USING ERRCODE = '55P03'; END $$;
      CREATE VIEW public.products AS SELECT * FROM public.products_lock_test
        WHERE public.raise_parent_lock_unavailable();
    `);
    try {
      let failure: unknown;
      try {
        await db.query("UPDATE public.product_variants SET price_cents=500 WHERE id=$1", [variant]);
      } catch (error) { failure = error; }
      expect(failure).toMatchObject({ code: "55P03" });
      expect((failure as Error).message).toMatch(/\[product_busy\].*retry/i);
      const result = await db.query<{ price_cents: number }>("SELECT price_cents FROM public.product_variants WHERE id=$1", [variant]);
      expect(result.rows[0].price_cents).toBe(0);
    } finally {
      await db.exec(`DROP VIEW public.products; DROP FUNCTION public.raise_parent_lock_unavailable();
        ALTER TABLE public.products_lock_test RENAME TO products;`);
    }
  });

  it.each(["READ UNCOMMITTED", "REPEATABLE READ", "SERIALIZABLE"])(
    "fails closed at each paid-rail write boundary under %s", async (isolation) => {
      for (const write of [
        () => applyRails(actor, nextRails),
        () => db.query("UPDATE public.products SET payment_rails=$2::jsonb WHERE id=$1", [product, JSON.stringify(nextRails)]),
        () => db.query("INSERT INTO public.product_variants VALUES ($1,$2,500)", [variant, product]),
      ]) {
        await db.exec(`BEGIN ISOLATION LEVEL ${isolation}`);
        try {
          await expect(write()).rejects.toThrow(/product_rails_read_committed_required/i);
        } finally {
          await db.exec("ROLLBACK");
        }
      }
    },
  );

  it("still rejects an unauthorized RPC actor before checking isolation", async () => {
    await db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ");
    try {
      await expect(applyRails(stranger, nextRails)).rejects.toThrow(/staff|required|forbidden/i);
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it("allows normal product, variant and RPC writes at READ COMMITTED", async () => {
    await db.exec("BEGIN ISOLATION LEVEL READ COMMITTED");
    try {
      await applyRails(actor, nextRails);
      await db.query("UPDATE public.products SET price_cents=0 WHERE id=$1", [product]);
      await db.query("INSERT INTO public.product_variants VALUES ($1,$2,500)", [variant, product]);
      await db.exec("COMMIT");
    } catch (error) {
      await db.exec("ROLLBACK");
      throw error;
    }
  });

  it("grants RPC execution only to service_role", async () => {
    const signature = "public.admin_set_product_payment_rails_atomic(uuid,uuid,jsonb)";
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query<{ allowed: boolean }>("SELECT has_function_privilege($1,$2,'EXECUTE') AS allowed", [role, signature]);
      expect(result.rows[0].allowed).toBe(role === "service_role");
    }
  });
});
