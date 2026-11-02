// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "supabase/migrations");
const actor = "11111111-1111-4111-8111-111111111111";
const stranger = "22222222-2222-4222-8222-222222222222";
const superAdmin = "44444444-4444-4444-8444-444444444444";
const oldId = "33333333-3333-4333-8333-333333333333";
const hashA = "a".repeat(64);
const hashB = "b".repeat(64);
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'user');
    CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql IMMUTABLE
      AS $$ SELECT ($1 = '${actor}'::uuid AND $2 = 'admin'::public.app_role)
        OR ($1 = '${superAdmin}'::uuid AND $2 IN ('admin', 'super_admin')) $$;
    CREATE TABLE public.hitpay_settings (
      id integer primary key, whatsapp_number text, duitnow_account_name text CHECK (duitnow_account_name IS DISTINCT FROM 'FAIL'),
      duitnow_account_number text, duitnow_qr_image_url text, duitnow_qr_verified_at timestamptz,
      duitnow_qr_merchant_name text, updated_at timestamptz, updated_by uuid
    );
    CREATE TABLE public.store_duitnow_qr_history (
      id uuid primary key default gen_random_uuid(), image_path text NOT NULL CHECK (image_path <> 'fail'),
      merchant_name text, verify_result jsonb NOT NULL DEFAULT '{}'::jsonb, uploaded_by uuid,
      created_at timestamptz NOT NULL DEFAULT now(), activated_at timestamptz, deactivated_at timestamptz
    );
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, actor_email text,
      action text NOT NULL, resource_type text NOT NULL, resource_id text,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(),
      target_table text, target_id text, before jsonb, after jsonb
    );
    CREATE TABLE public.store_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid, action text NOT NULL,
      entity text NOT NULL, entity_id uuid, before jsonb, after jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  const old = readFileSync(join(dir, "20261031000000_multirail_payment_orchestration.sql"), "utf8");
  const start = old.indexOf("CREATE OR REPLACE FUNCTION public.admin_update_whatsapp_duitnow(");
  const end = old.indexOf("-- 5. Receipt OCR fields", start);
  if (start < 0 || end < 0) throw new Error("Baseline manual settings RPC not found");
  await db.exec(old.slice(start, end));
  const migration = join(dir, "20261101102000_store_duitnow_qr_atomic.sql");
  if (existsSync(migration)) await db.exec(readFileSync(migration, "utf8"));
});
afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    DELETE FROM public.admin_audit_log;
    DELETE FROM public.store_audit_log;
    DELETE FROM public.store_duitnow_qr_history;
    DELETE FROM public.hitpay_settings;
    INSERT INTO public.hitpay_settings VALUES (1, '+60123456789', 'Old Merchant', '1234', 'old-verified-url',
      '2026-11-01T00:00:00Z', 'Old Merchant', now(), '${actor}');
    INSERT INTO public.store_duitnow_qr_history (id, image_path, merchant_name, account_name, activated_at)
      VALUES ('${oldId}', 'old.png', 'Old Merchant', 'Old Merchant', now());
  `);
});

async function manual(url: string | null, user = actor, accountName = "Old Merchant") {
  return db.query("SELECT public.admin_update_whatsapp_duitnow($1, $2, $3, $4, $5)", [
    user,
    "+60111111111",
    accountName,
    "5678",
    url,
  ]);
}
async function activate(path: string, account = "New Merchant", historyId: string | null = null) {
  return db.query<{ admin_activate_store_duitnow_qr: { history_id: string } }>(
    "SELECT public.admin_activate_store_duitnow_qr($1, $2, $3, $4, $5, $6::jsonb, $7)",
    [
      actor,
      "new-verified-url",
      path,
      "New Merchant",
      account,
      JSON.stringify({ emv_sha256: hashA }),
      historyId,
    ],
  );
}
async function state() {
  return {
    settings: (
      await db.query<{
        duitnow_qr_image_url: string | null;
        duitnow_qr_verified_at: string | null;
        duitnow_account_name: string | null;
        whatsapp_number: string | null;
      }>("SELECT * FROM public.hitpay_settings WHERE id=1")
    ).rows[0],
    history: (
      await db.query<{ id: string; activated_at: string | null; deactivated_at: string | null }>(
        "SELECT * FROM public.store_duitnow_qr_history ORDER BY created_at, id",
      )
    ).rows,
  };
}

describe.sequential("DuitNow QR database boundary", () => {
  it("keeps the QR repair migration after M4 and adds only M4-owned history schema", () => {
    const migrationNames = readdirSync(dir).filter((name) => /^20261101\d+.*\.sql$/.test(name)).sort();
    const m4Name = "20261101093000_rail_scoping_and_product_rails.sql";
    const repairName = "20261101102000_store_duitnow_qr_atomic.sql";
    expect(migrationNames.indexOf(m4Name)).toBeGreaterThanOrEqual(0);
    expect(migrationNames.indexOf(m4Name)).toBeLessThan(migrationNames.indexOf(repairName));

    const m4 = readFileSync(join(dir, m4Name), "utf8");
    const repair = readFileSync(join(dir, repairName), "utf8");
    expect(m4).toContain("CREATE TABLE IF NOT EXISTS public.store_duitnow_qr_history");
    expect(repair).toContain("ALTER TABLE public.store_duitnow_qr_history ADD COLUMN IF NOT EXISTS account_name text");
  });

  it("atomically records a URL-free store audit for a confirmed QR activation", async () => {
    await activate("new.png");
    const audit = await db.query<{ actor: string; action: string; entity: string; after: unknown }>(
      "SELECT actor, action, entity, after FROM public.store_audit_log",
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({ actor, action: "payment.duitnow_qr_uploaded", entity: "hitpay_settings" });
    expect(JSON.stringify(audit.rows[0])).not.toContain("new-verified-url");
    expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(1);
    expect((await state()).settings.duitnow_qr_image_url).toBe("new-verified-url");
  });

  it("rolls back settings, history and admin audit if the store audit fails", async () => {
    await db.exec(`CREATE FUNCTION public.fail_store_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'store audit down'; END $$;
      CREATE TRIGGER fail_store_audit BEFORE INSERT ON public.store_audit_log FOR EACH ROW EXECUTE FUNCTION public.fail_store_audit();`);
    try {
      await expect(activate("new.png")).rejects.toThrow(/store audit down/i);
      const s = await state();
      expect(s.settings.duitnow_qr_image_url).toBe("old-verified-url");
      expect(s.history).toHaveLength(1);
      expect(s.history[0].deactivated_at).toBeNull();
      expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(0);
      expect((await db.query("SELECT * FROM public.store_audit_log")).rows).toHaveLength(0);
    } finally {
      await db.exec("DROP TRIGGER fail_store_audit ON public.store_audit_log; DROP FUNCTION public.fail_store_audit()");
    }
  });

  it("refuses to change the verified URL through the generic service-only RPC", async () => {
    await expect(manual("attacker-url")).rejects.toThrow(/qr|verified|studio/i);
    expect((await state()).settings).toMatchObject({
      duitnow_qr_image_url: "old-verified-url",
      whatsapp_number: "+60123456789",
    });
  });

  it("keeps a verified QR bound to its active history identity while allowing unchanged contact edits", async () => {
    await expect(manual("old-verified-url", actor, "Different Merchant")).rejects.toThrow(
      /DUITNOW_QR_USE_VERIFIED_STUDIO/i,
    );
    expect((await state()).settings).toMatchObject({
      duitnow_qr_image_url: "old-verified-url",
      duitnow_account_name: "Old Merchant",
      whatsapp_number: "+60123456789",
    });
    expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(0);

    await expect(manual("old-verified-url", actor, "Old Merchant")).resolves.toBeTruthy();
    expect((await state()).settings).toMatchObject({
      duitnow_qr_image_url: "old-verified-url",
      duitnow_account_name: "Old Merchant",
      whatsapp_number: "+60111111111",
    });
    expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(1);
  });

  it("preserves the verified URL while allowing contact edits and rejects non-admin actors", async () => {
    await manual("old-verified-url");
    const s = (await state()).settings;
    expect(s).toMatchObject({
      whatsapp_number: "+60111111111",
      duitnow_qr_image_url: "old-verified-url",
      duitnow_account_number: "5678",
    });
    expect(s.duitnow_qr_verified_at).toBeTruthy();
    await expect(manual("old-verified-url", stranger)).rejects.toThrow(/PAYMENT_ADMIN_REQUIRED/i);
  });

  it("accepts a super_admin through the real has_role(admin) implication", async () => {
    await expect(manual("old-verified-url", superAdmin)).resolves.toBeTruthy();
    expect((await state()).settings.whatsapp_number).toBe("+60111111111");
    expect((await db.query<{ actor_id: string }>("SELECT actor_id FROM public.admin_audit_log")).rows).toEqual([
      { actor_id: superAdmin },
    ]);
  });

  it("atomically activates a verified upload and restores an existing history entry", async () => {
    const first = await activate("new.png");
    const historyId = first.rows[0].admin_activate_store_duitnow_qr.history_id;
    let s = await state();
    expect(s.settings).toMatchObject({
      duitnow_qr_image_url: "new-verified-url",
      duitnow_account_name: "New Merchant",
    });
    expect(s.history.filter((r) => r.activated_at && !r.deactivated_at)).toHaveLength(1);
    await activate("other.png", "Other Merchant");
    await activate("new.png", "New Merchant", historyId);
    s = await state();
    expect(s.history.filter((r) => r.activated_at && !r.deactivated_at).map((r) => r.id)).toEqual([
      historyId,
    ]);
  });

  it("binds a nameless QR to its confirmed account name across replacement and restore", async () => {
    const sql =
      "SELECT public.admin_activate_store_duitnow_qr($1, $2, $3, $4, $5, $6::jsonb, $7) AS result";
    const a = await db.query<{ result: { history_id: string } }>(sql, [
      actor,
      "url-a",
      "a.png",
      null,
      "Account A",
      JSON.stringify({ emv_sha256: hashA }),
      null,
    ]);
    const id = a.rows[0].result.history_id;
    await db.query(sql, [
      actor,
      "url-b",
      "b.png",
      "Merchant B",
      "Account B",
      JSON.stringify({ emv_sha256: hashB }),
      null,
    ]);
    await expect(
      db.query(sql, [
        actor,
        "url-a-restored",
        "a.png",
        null,
        "Account B",
        JSON.stringify({ emv_sha256: hashA }),
        id,
      ]),
    ).rejects.toThrow(/account|identity/i);
    await expect(
      db.query(sql, [
        actor,
        "url-a-restored",
        "a.png",
        null,
        "Account A",
        JSON.stringify({ emv_sha256: hashB }),
        id,
      ]),
    ).rejects.toThrow(/history_changed/i);
    await db.query(sql, [
      actor,
      "url-a-restored",
      "a.png",
      null,
      "Account A",
      JSON.stringify({ emv_sha256: hashA }),
      id,
    ]);
    const row = (
      await db.query<{ account_name: string }>(
        "SELECT account_name FROM public.store_duitnow_qr_history WHERE id=$1",
        [id],
      )
    ).rows[0];
    expect(row.account_name).toBe("Account A");
    expect((await state()).settings).toMatchObject({
      duitnow_account_name: "Account A",
      duitnow_qr_image_url: "url-a-restored",
    });
  });

  it("refuses a legacy row with no confirmed account name instead of guessing", async () => {
    await expect(activate("old.png", "Old Merchant", oldId)).rejects.toThrow(/history_changed/i);
    expect((await state()).settings.duitnow_qr_image_url).toBe("old-verified-url");
  });

  it("rolls back history and settings together on history or settings failure", async () => {
    await expect(activate("fail")).rejects.toThrow();
    let s = await state();
    expect(s.settings.duitnow_qr_image_url).toBe("old-verified-url");
    expect(s.history).toHaveLength(1);
    expect(s.history[0].deactivated_at).toBeNull();
    await expect(activate("new.png", "FAIL")).rejects.toThrow();
    s = await state();
    expect(s.settings.duitnow_qr_image_url).toBe("old-verified-url");
    expect(s.history).toHaveLength(1);
    expect(s.history[0].deactivated_at).toBeNull();
  });

  it("removes QR and history atomically, and does not report success when settings are missing", async () => {
    await db.query("SELECT public.admin_remove_store_duitnow_qr($1)", [actor]);
    let s = await state();
    expect(s.settings).toMatchObject({
      duitnow_qr_image_url: null,
      duitnow_qr_verified_at: null,
      duitnow_qr_merchant_name: null,
    });
    expect(s.history[0].deactivated_at).toBeTruthy();
    await db.exec(
      "DELETE FROM public.hitpay_settings; UPDATE public.store_duitnow_qr_history SET deactivated_at = NULL",
    );
    await expect(
      db.query("SELECT public.admin_remove_store_duitnow_qr($1)", [actor]),
    ).rejects.toThrow();
    s = await state();
    expect(s.history[0].deactivated_at).toBeNull();
  });

  it("rolls back removal if history cannot be changed", async () => {
    await db.exec(`CREATE FUNCTION public.fail_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'history write failed'; END $$;
      CREATE TRIGGER fail_history BEFORE UPDATE ON public.store_duitnow_qr_history FOR EACH ROW EXECUTE FUNCTION public.fail_history();`);
    try {
      await expect(
        db.query("SELECT public.admin_remove_store_duitnow_qr($1)", [actor]),
      ).rejects.toThrow(/history write failed/i);
      const s = await state();
      expect(s.settings.duitnow_qr_image_url).toBe("old-verified-url");
      expect(s.history[0].deactivated_at).toBeNull();
    } finally {
      await db.exec(
        "DROP TRIGGER fail_history ON public.store_duitnow_qr_history; DROP FUNCTION public.fail_history()",
      );
    }
  });

  it("keeps generic and QR mutation RPCs inaccessible to authenticated users", async () => {
    for (const signature of [
      "public.admin_update_whatsapp_duitnow(uuid,text,text,text,text)",
      "public.admin_activate_store_duitnow_qr(uuid,text,text,text,text,jsonb,uuid)",
      "public.admin_remove_store_duitnow_qr(uuid)",
    ]) {
      for (const role of ["anon", "authenticated"]) {
        const result = await db.query<{ allowed: boolean }>(
          "SELECT has_function_privilege($1, $2, 'EXECUTE') AS allowed",
          [role, signature],
        );
        expect(result.rows[0].allowed).toBe(false);
      }
      const service = await db.query<{ allowed: boolean }>(
        "SELECT has_function_privilege('service_role', $1, 'EXECUTE') AS allowed",
        [signature],
      );
      expect(service.rows[0].allowed).toBe(true);
    }
  });

  it("enforces role privileges when RPCs are actually invoked", async () => {
    const probes = [
      {
        sql: "SELECT public.admin_update_whatsapp_duitnow($1, $2, $3, $4, $5)",
        params: [actor, "+60111111111", "Old Merchant", "1234", "old-verified-url"],
      },
      {
        sql: "SELECT public.admin_activate_store_duitnow_qr($1, $2, $3, $4, $5, $6::jsonb, $7)",
        params: [
          actor,
          "new-verified-url",
          "new.png",
          "Merchant",
          "Merchant",
          JSON.stringify({ emv_sha256: hashA }),
          null,
        ],
      },
      { sql: "SELECT public.admin_remove_store_duitnow_qr($1)", params: [actor] },
    ];
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      try {
        for (const probe of probes)
          await expect(db.query(probe.sql, probe.params)).rejects.toThrow(/permission denied/i);
      } finally {
        await db.exec("RESET ROLE");
      }
    }
    await db.exec("SET ROLE service_role");
    try {
      for (const probe of probes)
        await expect(db.query(probe.sql, probe.params)).resolves.toBeTruthy();
    } finally {
      await db.exec("RESET ROLE");
    }
  });

  it("preserves super-admin QR studio authority and refuses non-admin actors", async () => {
    await expect(
      db.query("SELECT public.admin_remove_store_duitnow_qr($1)", [stranger]),
    ).rejects.toThrow(/PAYMENT_ADMIN_REQUIRED/i);
    await expect(
      db.query("SELECT public.admin_remove_store_duitnow_qr($1)", [superAdmin]),
    ).resolves.toBeTruthy();
    expect((await state()).settings.duitnow_qr_image_url).toBeNull();
  });
});
