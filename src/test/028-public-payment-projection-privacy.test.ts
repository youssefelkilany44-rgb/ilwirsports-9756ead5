// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const migrations = join(process.cwd(), "supabase/migrations");
const repair = join(migrations, "20261103050000_public_payment_account_mask.sql");
let db: PGlite;

function section(source: string, startMarker: string, endMarker: string) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start);
  if (start < 0 || end < 0) throw new Error("Expected payment migration section is missing");
  return source.slice(start, end);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.hitpay_secret_meta (slot text);
    CREATE TABLE public.hitpay_settings (
      id integer PRIMARY KEY, mode text, hitpay_enabled boolean, whatsapp_enabled boolean,
      duitnow_enabled boolean, whatsapp_number text, duitnow_qr_image_url text,
      duitnow_qr_verified_at timestamptz, duitnow_account_name text,
      duitnow_account_number text, domain_rules jsonb, updated_at timestamptz
    );
    CREATE TABLE public.public_payment_methods (
      id integer PRIMARY KEY, hitpay_enabled boolean, whatsapp_enabled boolean,
      duitnow_enabled boolean, hitpay_ready boolean, whatsapp_ready boolean,
      duitnow_ready boolean, whatsapp_number text, duitnow_qr_image_url text,
      duitnow_account_name text, duitnow_account_number text, domain_rules jsonb,
      updated_at timestamptz
    );
    ALTER TABLE public.public_payment_methods ENABLE ROW LEVEL SECURITY;
    CREATE POLICY public_read ON public.public_payment_methods FOR SELECT TO anon USING (true);
    GRANT SELECT ON public.public_payment_methods TO anon;
    GRANT ALL ON public.public_payment_methods TO service_role;
  `);
  const m4 = readFileSync(
    join(migrations, "20261101093000_rail_scoping_and_product_rails.sql"),
    "utf8",
  );
  await db.exec(
    section(
      m4,
      "CREATE OR REPLACE FUNCTION public.sync_public_payment_methods()",
      "REVOKE ALL ON FUNCTION public.sync_public_payment_methods()",
    ),
  );
  await db.exec(`CREATE TRIGGER sync_public_payment_methods AFTER INSERT OR UPDATE ON public.hitpay_settings
    FOR EACH ROW EXECUTE FUNCTION public.sync_public_payment_methods();`);
  const m1 = readFileSync(
    join(migrations, "20261101090000_payment_rail_effective_availability.sql"),
    "utf8",
  );
  await db.exec(
    section(
      m1,
      "CREATE OR REPLACE FUNCTION public.get_public_payment_methods()",
      "-- 5. Re-sync public_payment_methods",
    ),
  );
  await db.exec(`INSERT INTO public.hitpay_settings VALUES
    (1, 'sandbox', true, false, false, null, null, null, 'Synthetic merchant', '00123456789', '{}'::jsonb, now());`);
  if (existsSync(repair)) await db.exec(readFileSync(repair, "utf8"));
});

afterAll(async () => {
  await db?.close();
});

describe.sequential("public payment projection protects account digits", () => {
  it("masks an existing projected value and leaves the private setting intact", async () => {
    const result = await db.query<{ public_value: string; private_value: string }>(
      "SELECT (SELECT duitnow_account_number FROM public.public_payment_methods WHERE id=1) AS public_value, (SELECT duitnow_account_number FROM public.hitpay_settings WHERE id=1) AS private_value",
    );
    expect(result.rows[0]).toEqual({ public_value: "****", private_value: "00123456789" });
  });

  it("masks every future setting update for anonymous table and RPC reads", async () => {
    await db.exec("UPDATE public.hitpay_settings SET duitnow_account_number='00009999' WHERE id=1");
    await db.exec("SET ROLE anon");
    try {
      const result = await db.query<{ table_value: string; rpc_value: string }>(
        "SELECT (SELECT duitnow_account_number FROM public.public_payment_methods WHERE id=1) AS table_value, public.get_public_payment_methods()->>'duitnow_account_number' AS rpc_value",
      );
      expect(result.rows[0]).toEqual({ table_value: "****", rpc_value: "****" });
      const privilege = await db.query<{ private_select: boolean }>(
        "SELECT has_table_privilege('anon','public.hitpay_settings','select') AS private_select",
      );
      expect(privilege.rows[0].private_select).toBe(false);
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("masks an accidental raw value written directly to the public projection", async () => {
    await db.exec(
      "UPDATE public.public_payment_methods SET duitnow_account_number='00123456789' WHERE id=1",
    );
    const result = await db.query<{ value: string }>(
      "SELECT duitnow_account_number AS value FROM public.public_payment_methods WHERE id=1",
    );
    expect(result.rows[0].value).toBe("****");
  });

  it("masks a service-role insert and conflict update", async () => {
    await db.exec("SET ROLE service_role");
    try {
      await db.exec(`INSERT INTO public.public_payment_methods (id, duitnow_account_number)
        VALUES (1, '76543210') ON CONFLICT (id)
        DO UPDATE SET duitnow_account_number=EXCLUDED.duitnow_account_number`);
      const result = await db.query<{ value: string }>(
        "SELECT duitnow_account_number AS value FROM public.public_payment_methods WHERE id=1",
      );
      expect(result.rows[0].value).toBe("****");
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("keeps the projection constraint as a backstop if the mask trigger is disabled", async () => {
    await db.exec(
      "BEGIN; ALTER TABLE public.public_payment_methods DISABLE TRIGGER mask_public_payment_account_number;",
    );
    try {
      await expect(
        db.exec(
          "UPDATE public.public_payment_methods SET duitnow_account_number='1234' WHERE id=1",
        ),
      ).rejects.toThrow();
    } finally {
      await db.exec("ROLLBACK");
    }
  });

  it.each([
    [null, null],
    ["   ", null],
    ["1", "****"],
    ["12", "****"],
    ["123", "****"],
    ["1234", "****"],
    ["12 34 56", "****"],
    ["****7", "****"],
  ])("safely projects and re-projects %s", async (input, expected) => {
    await db.query("UPDATE public.hitpay_settings SET duitnow_account_number=$1 WHERE id=1", [
      input,
    ]);
    const read = () =>
      db.query<{ value: string | null }>(
        "SELECT duitnow_account_number AS value FROM public.public_payment_methods WHERE id=1",
      );
    expect((await read()).rows[0].value).toBe(expected);
    await db.exec(
      "UPDATE public.public_payment_methods SET duitnow_account_number=duitnow_account_number WHERE id=1",
    );
    expect((await read()).rows[0].value).toBe(expected);
  });
});
