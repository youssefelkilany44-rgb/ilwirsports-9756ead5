// @vitest-environment node
// Executes the M4 RPC definition against disposable PGlite state; this is not target-database proof.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const actor = "11111111-1111-4111-8111-111111111111";
const superAdmin = "22222222-2222-4222-8222-222222222222";
const moderator = "33333333-3333-4333-8333-333333333333";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','moderator');
    CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
      SELECT ($1 = '${actor}'::uuid AND $2 = 'admin'::public.app_role)
        OR ($1 = '${superAdmin}'::uuid AND $2 IN ('admin','super_admin'))
        OR ($1 = '${moderator}'::uuid AND $2 = 'moderator'::public.app_role)
    $$;
    CREATE TABLE public.hitpay_settings (
      id integer PRIMARY KEY, domain_rules jsonb, updated_at timestamptz, updated_by uuid
    );
    CREATE TABLE public.admin_audit_log (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_id uuid NOT NULL, action text NOT NULL, resource_type text NOT NULL,
      resource_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
    );
  `);

  const migration = readFileSync("supabase/migrations/20261101093000_rail_scoping_and_product_rails.sql", "utf8");
  const start = migration.indexOf("DROP FUNCTION IF EXISTS public.admin_update_domain_rule(");
  const end = migration.indexOf("-- 4. Store DuitNow QR verification columns", start);
  if (start < 0 || end < 0) throw new Error("M4 domain-rule RPC definition not found");
  await db.exec(migration.slice(start, end));
});

beforeEach(async () => {
  await db.exec("DELETE FROM public.admin_audit_log; DELETE FROM public.hitpay_settings;");
  await db.query(
    "INSERT INTO public.hitpay_settings VALUES (1,$1::jsonb,now(),$2::uuid)",
    [JSON.stringify({
      team_league: { hitpay: true, whatsapp: true, duitnow: true },
      flex_league: { hitpay: true, whatsapp: true, duitnow: true },
      memberships: { hitpay: true, whatsapp: false, duitnow: false },
      boosts: { hitpay: true, whatsapp: false, duitnow: false },
    }), actor],
  );
});

afterAll(async () => { await db?.close(); });

async function updateDomainRule(user: string, domain: string, rail: string, enabled: boolean | null) {
  return db.query(
    "SELECT public.admin_update_domain_rule($1::uuid,$2::text,$3::text,$4::boolean)",
    [user, domain, rail, enabled],
  );
}

async function currentRules() {
  return db.query<{ domain_rules: Record<string, Record<string, boolean | null>> }>(
    "SELECT domain_rules FROM public.hitpay_settings WHERE id=1",
  );
}

describe.sequential("M4 payment domain-rule database boundary", () => {
  it("keeps the RPC service-role only", async () => {
    const signature = "public.admin_update_domain_rule(uuid,text,text,boolean)";
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query<{ allowed: boolean }>(
        "SELECT has_function_privilege($1,$2,'EXECUTE') AS allowed",
        [role, signature],
      );
      expect(result.rows[0].allowed).toBe(role === "service_role");
    }
  });

  it("persists an authorized league toggle and one attributed admin audit", async () => {
    await updateDomainRule(actor, "team_league", "whatsapp", false);
    expect((await currentRules()).rows[0].domain_rules.team_league.whatsapp).toBe(false);
    const audit = await db.query<{ actor_id: string; action: string; resource_id: string }>(
      "SELECT actor_id, action, resource_id FROM public.admin_audit_log",
    );
    expect(audit.rows).toEqual([{ actor_id: actor, action: "payment.domain_rule_updated", resource_id: "team_league:whatsapp" }]);
  });

  it("uses the live has_role(admin) semantics for super_admin", async () => {
    await updateDomainRule(superAdmin, "flex_league", "duitnow", false);
    expect((await currentRules()).rows[0].domain_rules.flex_league.duitnow).toBe(false);
    expect((await db.query<{ actor_id: string }>("SELECT actor_id FROM public.admin_audit_log")).rows).toEqual([
      { actor_id: superAdmin },
    ]);
  });

  it("rejects null enabled state before changing settings or auditing", async () => {
    await expect(updateDomainRule(actor, "team_league", "whatsapp", null)).rejects.toThrow(
      /PAYMENT_DOMAIN_RULE_ENABLED_INVALID/i,
    );
    expect((await currentRules()).rows[0].domain_rules.team_league.whatsapp).toBe(true);
    expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(0);
  });

  it("fails without a singleton settings row and does not record a success audit", async () => {
    await db.exec("DELETE FROM public.hitpay_settings WHERE id=1");
    await expect(updateDomainRule(actor, "team_league", "whatsapp", false)).rejects.toThrow(
      /PAYMENT_SETTINGS_MISSING/i,
    );
    expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(0);
  });

  it("preserves actor denial and the memberships/boosts HitPay-only locks", async () => {
    await expect(updateDomainRule(moderator, "team_league", "whatsapp", false)).rejects.toThrow(
      /PAYMENT_ADMIN_REQUIRED/i,
    );
    await expect(updateDomainRule(actor, "memberships", "whatsapp", true)).rejects.toThrow(
      /rail_not_allowed_for_domain/i,
    );
    await expect(updateDomainRule(actor, "boosts", "hitpay", false)).rejects.toThrow(
      /rail_not_allowed_for_domain/i,
    );
    expect((await currentRules()).rows[0].domain_rules.team_league.whatsapp).toBe(true);
    expect((await db.query("SELECT * FROM public.admin_audit_log")).rows).toHaveLength(0);
  });
});
