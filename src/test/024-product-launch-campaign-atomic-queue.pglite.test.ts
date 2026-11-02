/**
 * R028-13 follow-up: execute the shipped product-launch queue RPC in PGlite.
 * Proves actor validation, cap enforcement, idempotent reconciliation, and
 * campaign/audit/nonce atomicity locally. This is not live database proof.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261102160000_product_launch_campaign_atomic_queue.sql";
const sql = readFileSync(join(root, MIGRATION), "utf8");

const ADMIN = "11111111-1111-4111-8111-111111111111";
const PLAIN = "22222222-2222-4222-8222-222222222222";
const PRODUCT = "33333333-3333-4333-8333-333333333333";

const DEFAULT_ARGS = [
  ADMIN,
  "AAAAAAAAAAAAAAAAAAAAAA",
  PRODUCT,
  "ILWIR Tee — New Drop",
  "ILWIR Tee is now available.",
  "/product/ilwir-tee",
  { type: "all" },
  "all_athletes",
  null,
  "Approved product launch campaign",
  ["push"],
  ["email"],
];

let db: PGlite;

async function queueCampaign(args: unknown[] = DEFAULT_ARGS) {
  return db.query<{ result: Record<string, unknown> }>(
    `SELECT public.admin_queue_product_launch_campaign(
      $1::uuid, $2::text, $3::uuid, $4::text, $5::text, $6::text,
      $7::jsonb, $8::text, $9::timestamptz, $10::text, $11::jsonb, $12::jsonb
    ) AS result`,
    args.map((value, index) =>
      index === 6 || index === 10 || index === 11 ? JSON.stringify(value) : value,
    ),
  );
}

async function reconcileCampaign(nonce = "AAAAAAAAAAAAAAAAAAAAAA", actor = ADMIN) {
  return db.query<{ result: Record<string, unknown> }>(
    "SELECT public.admin_reconcile_product_launch_campaign_confirmation($1::uuid, $2::text) AS result",
    [actor, nonce],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE TYPE public.app_role AS ENUM ('admin', 'super_admin', 'user');
    CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE OR REPLACE FUNCTION public.has_role(p_user_id uuid, p_role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT p_role = 'admin'::public.app_role AND EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = p_user_id AND role IN ('admin'::public.app_role, 'super_admin'::public.app_role)
      )
    $$;
    CREATE TABLE public.products (
      id uuid PRIMARY KEY,
      title text NOT NULL,
      slug text,
      status text,
      is_active boolean,
      catalog_visible boolean,
      archived_at timestamptz,
      draft_of uuid
    );
    CREATE TABLE public.push_campaigns (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL,
      body text NOT NULL,
      url text,
      category text,
      status text NOT NULL,
      scheduled_at timestamptz,
      audience jsonb NOT NULL,
      deep_link_target jsonb,
      created_by uuid,
      is_test boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.store_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      actor uuid,
      action text NOT NULL,
      entity text NOT NULL,
      entity_id uuid,
      before jsonb,
      after jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.mcp_confirm_token_uses (
      nonce text PRIMARY KEY,
      actor_id uuid NOT NULL,
      tool text NOT NULL,
      used_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${ADMIN}', 'admin'), ('${PLAIN}', 'user');
    INSERT INTO public.products (id, title, slug, status, is_active, catalog_visible)
    VALUES ('${PRODUCT}', 'ILWIR Tee', 'ilwir-tee', 'published', true, true);
  `);
  await db.exec(sql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.query(`SELECT set_config('request.jwt.claim.role', 'service_role', false);`);
  await db.exec(`
    DELETE FROM public.push_campaigns;
    DELETE FROM public.store_audit_log;
    DELETE FROM public.mcp_confirm_token_uses;
    UPDATE public.products SET
      status = 'published', is_active = true, catalog_visible = true,
      archived_at = NULL, draft_of = NULL
    WHERE id = '${PRODUCT}';
  `);
});

describe("admin_queue_product_launch_campaign — atomic queue authority", () => {
  it("creates campaign, audit, and confirmation ledger together", async () => {
    const result = (await queueCampaign()).rows[0].result;
    expect(result).toMatchObject({ ok: true, status: "queued", already_queued: false });

    const counts = await db.query<{ campaigns: number; audits: number; tokens: number }>(`
      SELECT
        (SELECT count(*)::int FROM public.push_campaigns) AS campaigns,
        (SELECT count(*)::int FROM public.store_audit_log WHERE action = 'store.broadcast_product_launch') AS audits,
        (SELECT count(*)::int FROM public.mcp_confirm_token_uses WHERE tool = 'admin_broadcast_product_launch') AS tokens
    `);
    expect(counts.rows[0]).toEqual({ campaigns: 1, audits: 1, tokens: 1 });

    const reconciled = (await reconcileCampaign()).rows[0].result;
    expect(reconciled).toMatchObject({
      found: true,
      ok: true,
      campaign_id: result.campaign_id,
      status: "queued",
      channels_queued: ["push"],
      channels_not_queued: ["email"],
      target_segment: "all_athletes",
      already_queued: true,
    });
  });

  it("reports no prior result without creating or consuming anything", async () => {
    const result = (await reconcileCampaign("CCCCCCCCCCCCCCCCCCCCCC")).rows[0].result;
    expect(result).toEqual({ found: false });
    const counts = await db.query<{ campaigns: number; tokens: number }>(`
      SELECT (SELECT count(*)::int FROM public.push_campaigns) AS campaigns,
             (SELECT count(*)::int FROM public.mcp_confirm_token_uses) AS tokens
    `);
    expect(counts.rows[0]).toEqual({ campaigns: 0, tokens: 0 });
  });

  it("returns the original campaign for an exact confirmation retry", async () => {
    const first = (await queueCampaign()).rows[0].result;
    const replay = (await queueCampaign()).rows[0].result;

    expect(replay).toMatchObject({
      ok: true,
      campaign_id: first.campaign_id,
      status: "queued",
      already_queued: true,
    });
    const count = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.push_campaigns",
    );
    expect(count.rows[0].n).toBe(1);
  });

  it("rejects a forged non-admin actor in the service-role RPC", async () => {
    const args = [...DEFAULT_ARGS];
    args[0] = PLAIN;
    await expect(queueCampaign(args)).rejects.toThrow("PRODUCT_LAUNCH_ADMIN_REQUIRED");
    const count = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.push_campaigns",
    );
    expect(count.rows[0].n).toBe(0);
  });

  it("enforces the cap after serialization and creates no second campaign", async () => {
    await queueCampaign();
    const second = [...DEFAULT_ARGS];
    second[1] = "BBBBBBBBBBBBBBBBBBBBBB";
    await expect(queueCampaign(second)).rejects.toThrow("PROMO_DAILY_CAP_REACHED");
    const count = await db.query<{ campaigns: number; audits: number }>(`
      SELECT (SELECT count(*)::int FROM public.push_campaigns) AS campaigns,
             (SELECT count(*)::int FROM public.store_audit_log) AS audits
    `);
    expect(count.rows[0]).toEqual({ campaigns: 1, audits: 1 });
  });

  it("rolls back campaign and nonce when the audit insert fails", async () => {
    await db.exec(`
      CREATE FUNCTION public.test_reject_product_launch_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN
        IF NEW.action = 'store.broadcast_product_launch' THEN RAISE EXCEPTION 'test audit failure'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER test_reject_product_launch_audit
      BEFORE INSERT ON public.store_audit_log
      FOR EACH ROW EXECUTE FUNCTION public.test_reject_product_launch_audit();
    `);
    await expect(queueCampaign()).rejects.toThrow("PRODUCT_LAUNCH_AUDIT_WRITE_FAILED");
    await db.exec(`DROP TRIGGER test_reject_product_launch_audit ON public.store_audit_log;`);
    await db.exec(`DROP FUNCTION public.test_reject_product_launch_audit();`);

    const counts = await db.query<{ campaigns: number; tokens: number }>(`
      SELECT (SELECT count(*)::int FROM public.push_campaigns) AS campaigns,
             (SELECT count(*)::int FROM public.mcp_confirm_token_uses) AS tokens
    `);
    expect(counts.rows[0]).toEqual({ campaigns: 0, tokens: 0 });
  });

  it("refuses an inactive product and exposes the RPCs only to service_role", async () => {
    await db.exec(`UPDATE public.products SET is_active = false WHERE id = '${PRODUCT}';`);
    await expect(queueCampaign()).rejects.toThrow("PRODUCT_LAUNCH_PRODUCT_NOT_PUBLISHED");

    const privileges = await db.query<{
      anon_can_execute: boolean;
      service_can_execute: boolean;
      anon_reconcile: boolean;
      service_reconcile: boolean;
    }>(`
      SELECT
        has_function_privilege('anon', 'public.admin_queue_product_launch_campaign(uuid,text,uuid,text,text,text,jsonb,text,timestamptz,text,jsonb,jsonb)', 'EXECUTE') AS anon_can_execute,
        has_function_privilege('service_role', 'public.admin_queue_product_launch_campaign(uuid,text,uuid,text,text,text,jsonb,text,timestamptz,text,jsonb,jsonb)', 'EXECUTE') AS service_can_execute,
        has_function_privilege('anon', 'public.admin_reconcile_product_launch_campaign_confirmation(uuid,text)', 'EXECUTE') AS anon_reconcile,
        has_function_privilege('service_role', 'public.admin_reconcile_product_launch_campaign_confirmation(uuid,text)', 'EXECUTE') AS service_reconcile
    `);
    expect(privileges.rows[0]).toEqual({
      anon_can_execute: false,
      service_can_execute: true,
      anon_reconcile: false,
      service_reconcile: true,
    });
    const count = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM public.push_campaigns",
    );
    expect(count.rows[0].n).toBe(0);
  });

  it("pins the advisory transaction lock and documents its same-tool scope", () => {
    expect(sql).toMatch(/pg_advisory_xact_lock\s*\(/i);
    expect(sql).toContain("Other promo campaign writers do not call this RPC");
  });
});
