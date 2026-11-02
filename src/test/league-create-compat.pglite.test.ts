// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/20261103040000_league_create_review_status_compat.sql"),
  "utf8",
);
const legacyFile = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026090100_league_lifecycle_guarded_delete.sql"),
  "utf8",
);
const legacy = legacyFile.slice(
  legacyFile.indexOf("CREATE OR REPLACE FUNCTION public.create_league_with_lifecycle_audit("),
  legacyFile.indexOf("CREATE OR REPLACE FUNCTION public.create_season_with_lifecycle_audit("),
);
const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const eleven = "text,text,text,text,text,text,text,uuid,uuid,jsonb,text";
const twelve = `${eleven},text`;
const legacyName = "create_league_with_lifecycle_audit";
const newName = "create_league_with_lifecycle_audit_v2";
const args = (slug: string, format = "team") => [
  " Test league ",
  slug,
  " football ",
  format,
  null,
  null,
  null,
  null,
  actor,
  { scoring: "goals" },
  null,
];
const placeholders = "$1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN;
    CREATE SCHEMA auth;
    CREATE TYPE public.league_status AS ENUM ('draft','open');
    CREATE TYPE public.competition_review_status AS ENUM ('pending_review','approved','rejected');
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'service_role')::text
    $$;
    CREATE TABLE public.leagues (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text UNIQUE, sport text, format text,
      city text, region text, description text, club_id uuid, organizer_id uuid, organizer_user_id uuid,
      sport_config jsonb NOT NULL DEFAULT '{}'::jsonb, play_format text,
      status public.league_status NOT NULL DEFAULT 'draft',
      review_status public.competition_review_status NOT NULL DEFAULT 'approved'
    );
    CREATE TABLE public.league_divisions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), league_id uuid REFERENCES public.leagues(id) ON DELETE CASCADE,
      code text, name text, min_rating integer, max_rating integer, sort integer
    );
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL,
      action text NOT NULL, resource_type text NOT NULL, resource_id text, metadata jsonb NOT NULL
    );
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  `);
  await db.exec(legacy);
  await db.exec(migration);
});
afterAll(async () => {
  await db.close();
});

async function count(sql: string, values: unknown[] = []) {
  const rows = (await db.query<{ count: number }>(sql, values)).rows;
  return Number(rows[0].count);
}

describe("league create compatible RPCs", () => {
  it("retains the 11-argument legacy function and its defaulted SQL arguments", async () => {
    const result = await db.query<{ result: { league: { id: string; review_status: string } } }>(
      `SELECT public.${legacyName}(${placeholders}) result`,
      args("legacy-eleven"),
    );
    expect(result.rows[0].result.league.review_status).toBe("approved");
    const defaults = await db.query<{ result: { league: { review_status: string } } }>(
      `SELECT public.${legacyName}(p_name => $1, p_slug => $2, p_sport => $3, p_format => $4,
        p_city => $5, p_region => $6, p_description => $7, p_club_id => $8, p_actor_id => $9) result`,
      args("legacy-defaults").slice(0, 9),
    );
    expect(defaults.rows[0].result.league.review_status).toBe("approved");
  });

  it("offers exactly one signature at each distinct RPC name, avoiding named-request overload ambiguity", async () => {
    const functions = await db.query<{
      proname: string;
      pronargs: number;
      pronargdefaults: number;
    }>(
      `SELECT proname, pronargs, pronargdefaults FROM pg_proc JOIN pg_namespace n ON n.oid = pronamespace
       WHERE n.nspname = 'public' AND proname = ANY($1::text[]) ORDER BY proname`,
      [[legacyName, newName]],
    );
    expect(functions.rows).toEqual([
      { proname: legacyName, pronargs: 11, pronargdefaults: 2 },
      { proname: newName, pronargs: 12, pronargdefaults: 0 },
    ]);
  });

  it("inserts pending_review and the actor's audit in one new named-parameter call", async () => {
    const result = await db.query<{
      result: { league: { id: string; status: string; review_status: string; name: string } };
    }>(
      `SELECT public.${newName}(p_name => $1, p_slug => $2, p_sport => $3, p_format => $4,
       p_city => $5, p_region => $6, p_description => $7, p_club_id => $8, p_actor_id => $9,
       p_sport_config => $10::jsonb, p_play_format => $11, p_review_status => $12) result`,
      [...args("pending-named"), "pending_review"],
    );
    const league = result.rows[0].result.league;
    expect(league).toMatchObject({
      name: "Test league",
      status: "draft",
      review_status: "pending_review",
    });
    const audit = await db.query<{ actor_id: string; metadata: { review_status: string } }>(
      "SELECT actor_id, metadata FROM public.admin_audit_log WHERE action='league.create' AND resource_id=$1",
      [league.id],
    );
    expect(audit.rows).toMatchObject([
      { actor_id: actor, metadata: { review_status: "pending_review" } },
    ]);
  });

  it("retains staff-approved creation and transactional Flex division seeding", async () => {
    const result = await db.query<{ result: { league: { id: string; review_status: string } } }>(
      `SELECT public.${newName}(${placeholders},$12) result`,
      [...args("flex-approved", "flex_doubles"), "approved"],
    );
    expect(result.rows[0].result.league.review_status).toBe("approved");
    expect(
      await count("SELECT count(*) FROM public.league_divisions WHERE league_id=$1", [
        result.rows[0].result.league.id,
      ]),
    ).toBe(5);
  });

  it.each(["rejected", "invented", null])(
    "rejects invalid review status %s without writes",
    async (review) => {
      await expect(
        db.query(`SELECT public.${newName}(${placeholders},$12)`, [
          ...args(`bad-${String(review)}`),
          review,
        ]),
      ).rejects.toThrow(/LEAGUE_CREATE_REVIEW_STATUS_INVALID/);
      expect(
        await count("SELECT count(*) FROM public.leagues WHERE slug=$1", [`bad-${String(review)}`]),
      ).toBe(0);
    },
  );

  it("denies anon and authenticated execute on both functions", async () => {
    for (const [name, signature] of [
      [legacyName, eleven],
      [newName, twelve],
    ]) {
      const result = await db.query<{ role_name: string; allowed: boolean }>(
        `SELECT r.rolname role_name, has_function_privilege(r.rolname, $1, 'EXECUTE') allowed
         FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role') ORDER BY r.rolname`,
        [`public.${name}(${signature})`],
      );
      expect(result.rows).toEqual([
        { role_name: "anon", allowed: false },
        { role_name: "authenticated", allowed: false },
        { role_name: "service_role", allowed: true },
      ]);
    }
  });

  it("denies direct SQL invocation by anon and authenticated roles", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SET ROLE ${role}`);
      try {
        await expect(
          db.query(`SELECT public.${legacyName}(${placeholders})`, args(`denied-old-${role}`)),
        ).rejects.toThrow(/permission denied/);
        await expect(
          db.query(`SELECT public.${newName}(${placeholders},$12)`, [
            ...args(`denied-new-${role}`),
            "pending_review",
          ]),
        ).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("RESET ROLE");
      }
    }
  });

  it("enforces the service-role claim even when function execute is otherwise available", async () => {
    await db.exec("SELECT set_config('request.jwt.claim.role','authenticated',false)");
    try {
      await expect(
        db.query(`SELECT public.${newName}(${placeholders},$12)`, [
          ...args("claim-denied"),
          "pending_review",
        ]),
      ).rejects.toThrow(/SERVICE_ROLE_REQUIRED/);
      expect(await count("SELECT count(*) FROM public.leagues WHERE slug='claim-denied'")).toBe(0);
    } finally {
      await db.exec("SELECT set_config('request.jwt.claim.role','service_role',false)");
    }
  });

  it("rejects invalid actor and input while preserving no-write semantics", async () => {
    const invalid = args("invalid-actor");
    invalid[8] = null;
    await expect(
      db.query(`SELECT public.${newName}(${placeholders},$12)`, [...invalid, "pending_review"]),
    ).rejects.toThrow(/LEAGUE_CREATE_INPUT_INVALID/);
    expect(await count("SELECT count(*) FROM public.leagues WHERE slug='invalid-actor'")).toBe(0);
  });

  it("rolls back the league and Flex divisions if the audit insert fails", async () => {
    await db.exec(`
      CREATE FUNCTION public.fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced audit failure'; END $$;
      CREATE TRIGGER fail_audit BEFORE INSERT ON public.admin_audit_log FOR EACH ROW EXECUTE FUNCTION public.fail_audit();
    `);
    try {
      const result = await db.query<{ result: { ok: boolean; audit_failed: boolean } }>(
        `SELECT public.${newName}(${placeholders},$12) result`,
        [...args("audit-failure", "flex_singles"), "pending_review"],
      );
      expect(result.rows[0].result).toMatchObject({ ok: false, audit_failed: true });
      expect(await count("SELECT count(*) FROM public.leagues WHERE slug='audit-failure'")).toBe(0);
      expect(
        await count(
          "SELECT count(*) FROM public.league_divisions d LEFT JOIN public.leagues l ON l.id=d.league_id WHERE l.id IS NULL",
        ),
      ).toBe(0);
    } finally {
      await db.exec(
        "DROP TRIGGER fail_audit ON public.admin_audit_log; DROP FUNCTION public.fail_audit()",
      );
    }
  });
});
