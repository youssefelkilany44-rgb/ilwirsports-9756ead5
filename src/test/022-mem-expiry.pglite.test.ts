/**
 * 022 / lane MEM / T090 — membership expiry + supersede, executed against PGlite.
 *
 * What is REAL here: the shipped `reconcile_memberships` body from
 * supabase/migrations/20261022093000_membership_expiry_supersede.sql, the real
 * `membership_status` members (active, past_due, cancelled, expired), the real
 * `membership_tier` / `membership_provider` enums and the real column set.
 *
 * What is STUBBED: a minimal copy of the three tables (no RLS, no other
 * columns). pg_cron does not exist in PGlite, so the schedule block is skipped
 * by its own `pg_extension` guard — that guard is also why the file is safe to
 * apply to a database without pg_cron.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022093000_membership_expiry_supersede.sql";
const sql = readFileSync(join(root, MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const m = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!m) throw new Error(`function ${name} not found in ${MIGRATION}`);
  return m[0];
}

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE TYPE public.membership_status AS ENUM ('active','past_due','cancelled','expired');
    CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
    CREATE TYPE public.membership_provider AS ENUM ('manual','hitpay','stripe');

    CREATE TABLE public.memberships (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      tier public.membership_tier NOT NULL,
      status public.membership_status NOT NULL DEFAULT 'active',
      period_start timestamptz NOT NULL DEFAULT now(),
      period_end timestamptz,
      provider public.membership_provider NOT NULL DEFAULT 'manual',
      provider_ref text,
      recurring_billing_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.membership_billing_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      provider public.membership_provider NOT NULL,
      event_id text NOT NULL UNIQUE,
      event_type text NOT NULL,
      user_id uuid,
      payload jsonb
    );
  `);
  await db.exec(extractFunction(sql, "reconcile_memberships"));
});

beforeEach(async () => {
  await db.exec(`DELETE FROM public.membership_billing_events; DELETE FROM public.memberships;`);
});

async function addMembership(userId: string, tier: string, status: string, periodEnd: string | null) {
  await db.query(
    `INSERT INTO public.memberships (user_id, tier, status, period_end)
     VALUES ($1, $2::public.membership_tier, $3::public.membership_status, $4::timestamptz)`,
    [userId, tier, status, periodEnd],
  );
}

async function reconcile() {
  const { rows } = await db.query<{ result: any }>(`SELECT public.reconcile_memberships(5000) AS result`);
  return rows[0].result;
}

async function statusOf(userId: string, tier: string) {
  const { rows } = await db.query<{ status: string }>(
    `SELECT status::text AS status FROM public.memberships WHERE user_id = $1 AND tier = $2::public.membership_tier`,
    [userId, tier],
  );
  return rows[0]?.status;
}

describe("membership reconciliation", () => {
  it("expires an active row whose paid period ended", async () => {
    await addMembership(USER, "pro", "active", "2026-01-01T00:00:00Z");
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 1, superseded: 0 });
    expect(await statusOf(USER, "pro")).toBe("expired");
  });

  it("expires a past_due row past its period", async () => {
    await addMembership(USER, "plus", "past_due", "2026-02-01T00:00:00Z");
    await reconcile();
    expect(await statusOf(USER, "plus")).toBe("expired");
  });

  it("leaves a live membership alone", async () => {
    await addMembership(USER, "pro", "active", "2030-01-01T00:00:00Z");
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 0, superseded: 0 });
    expect(await statusOf(USER, "pro")).toBe("active");
  });

  it("leaves a membership with no period_end (lifetime) alone", async () => {
    await addMembership(USER, "elite", "active", null);
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 0, superseded: 0 });
    expect(await statusOf(USER, "elite")).toBe("active");
  });

  it("keeps only the highest unexpired tier active and records the supersede", async () => {
    await addMembership(USER, "plus", "active", "2030-01-01T00:00:00Z");
    await addMembership(USER, "pro", "active", "2030-01-01T00:00:00Z");
    await addMembership(USER, "elite", "active", "2030-01-01T00:00:00Z");

    const result = await reconcile();
    expect(result).toMatchObject({ expired: 0, superseded: 2 });
    expect(await statusOf(USER, "elite")).toBe("active");
    expect(await statusOf(USER, "pro")).toBe("expired");
    expect(await statusOf(USER, "plus")).toBe("expired");

    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.membership_billing_events WHERE event_type = 'membership_superseded'`,
    );
    expect(rows[0].n).toBe(2);
  });

  it("expires first, then supersedes — an expired elite never outranks a live pro", async () => {
    await addMembership(USER, "elite", "active", "2026-01-01T00:00:00Z"); // lapsed
    await addMembership(USER, "pro", "active", "2030-01-01T00:00:00Z"); // live
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 1, superseded: 0 });
    expect(await statusOf(USER, "elite")).toBe("expired");
    expect(await statusOf(USER, "pro")).toBe("active");
  });

  it("is idempotent: a second run changes nothing", async () => {
    await addMembership(USER, "elite", "active", "2026-01-01T00:00:00Z");
    await addMembership(USER, "pro", "active", "2030-01-01T00:00:00Z");
    await reconcile();
    const second = await reconcile();
    expect(second).toMatchObject({ expired: 0, superseded: 0 });
  });

  it("never deletes a row — the billing history is the audit trail", async () => {
    await addMembership(USER, "pro", "active", "2026-01-01T00:00:00Z");
    await reconcile();
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.memberships`);
    expect(rows[0].n).toBe(1);
    // Real statements only — the file's own prose says "Never TRUNCATE/DELETE".
    expect(sql).not.toMatch(/^\s*(TRUNCATE|DELETE\s+FROM)\b/im);
  });

  it("handles several users independently", async () => {
    await addMembership(USER, "pro", "active", "2026-01-01T00:00:00Z");
    await addMembership(USER2, "pro", "active", "2030-01-01T00:00:00Z");
    await reconcile();
    expect(await statusOf(USER, "pro")).toBe("expired");
    expect(await statusOf(USER2, "pro")).toBe("active");
  });

  it("keeps a lapsed row inside the 3-day owner grace window", async () => {
    await addMembership(USER, "pro", "active", new Date(Date.now() - 1 * 86400000).toISOString());
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 0, superseded: 0 });
    expect(await statusOf(USER, "pro")).toBe("active");
  });

  it("expires a row once the 3-day grace has passed", async () => {
    await addMembership(USER, "pro", "active", new Date(Date.now() - 4 * 86400000).toISOString());
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 1 });
    expect(await statusOf(USER, "pro")).toBe("expired");
  });

  it("never expires a row with live recurring billing; a lapsed one-off row with only a provider reference does expire (owner 2026-10-24)", async () => {
    await db.query(
      `INSERT INTO public.memberships (user_id, tier, status, period_end, recurring_billing_id)
       VALUES ($1, 'pro', 'active', '2026-01-01T00:00:00Z', 'sub_live_1')`,
      [USER],
    );
    await db.query(
      `INSERT INTO public.memberships (user_id, tier, status, period_end, provider_ref)
       VALUES ($1, 'plus', 'active', '2026-01-01T00:00:00Z', 'hp_ref_9')`,
      [USER2],
    );
    const result = await reconcile();
    expect(result).toMatchObject({ expired: 1 });
    expect(await statusOf(USER, "pro")).toBe("active");
    expect(await statusOf(USER2, "plus")).toBe("expired");
  });

  it("never supersedes a lower row that carries live recurring billing", async () => {
    await addMembership(USER, "elite", "active", "2030-01-01T00:00:00Z");
    await db.query(
      `INSERT INTO public.memberships (user_id, tier, status, period_end, recurring_billing_id)
       VALUES ($1, 'pro', 'active', '2030-01-01T00:00:00Z', 'sub_pro_1')`,
      [USER],
    );
    const result = await reconcile();
    expect(result).toMatchObject({ superseded: 0 });
    expect(await statusOf(USER, "pro")).toBe("active");
    expect(await statusOf(USER, "elite")).toBe("active");
  });

  it("supersedes lower rows without recurring billing even when the top tier is recurring", async () => {
    await db.query(
      `INSERT INTO public.memberships (user_id, tier, status, period_end, recurring_billing_id)
       VALUES ($1, 'elite', 'active', '2030-01-01T00:00:00Z', 'sub_elite_1')`,
      [USER],
    );
    await addMembership(USER, "pro", "active", "2030-01-01T00:00:00Z");
    await addMembership(USER, "plus", "active", "2030-01-01T00:00:00Z");
    const result = await reconcile();
    expect(result).toMatchObject({ superseded: 2 });
    expect(await statusOf(USER, "elite")).toBe("active");
    expect(await statusOf(USER, "pro")).toBe("expired");
    expect(await statusOf(USER, "plus")).toBe("expired");
  });

  it("is service-role only and takes an advisory lock", () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.reconcile_memberships\(integer\) FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.reconcile_memberships\(integer\) TO service_role/);
    expect(sql).toMatch(/pg_try_advisory_xact_lock/);
    expect(sql).toMatch(/FOR UPDATE SKIP LOCKED/);
  });
});
