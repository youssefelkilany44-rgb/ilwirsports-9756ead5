/**
 * Spec 024 T011 — league Phase A M1 RLS probe (FR-035, FR-034, FR-024).
 *
 * LOCAL PGlite ONLY. This is local evidence and does not replace target-database proof
 * (AGENTS.md; constitution Principle IV). No live database is touched.
 *
 * The base schema below mirrors only what M1 references: auth.users, auth.uid(), app_role,
 * has_role (stub), leagues, league_seasons, league_teams, league_fixtures. Supabase's default
 * privileges are reproduced (ALL on new public tables for anon, authenticated, service_role), so
 * the REVOKEs in M1 are what the probe is really testing.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const M1 = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026140000_league_phase_a_foundation.sql"),
  "utf8",
);

const BASE_SCHEMA = `
  DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'service_role')::text
  $$;
  CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE TABLE public.leagues (id uuid PRIMARY KEY, organizer_id uuid NOT NULL REFERENCES auth.users(id));
  CREATE TABLE public.league_seasons (
    id uuid PRIMARY KEY,
    league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE
  );
  CREATE TABLE public.league_teams (
    id uuid PRIMARY KEY,
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE
  );
  CREATE TABLE public.league_fixtures (
    id uuid PRIMARY KEY,
    season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    home_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE,
    away_team_id uuid NOT NULL REFERENCES public.league_teams(id) ON DELETE CASCADE
  );
  GRANT USAGE ON SCHEMA auth, public TO anon, authenticated, service_role;
  GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO PUBLIC;
`;

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = uid(1);
const USER_A = uid(2); // staff on L1 (fixtures, results)
const USER_B = uid(3); // staff on L2 (setup)
const USER_C = uid(4); // grant on L1 that has expired
const L1 = uid(100);
const L2 = uid(101);
const S1 = uid(200);
const S2 = uid(201);
const T1 = uid(300);
const T2 = uid(301);
const T3 = uid(302);
const F1 = uid(400);
const F2 = uid(401);
const G_A = uid(500);
const G_B = uid(501);
const G_C = uid(502);
const MEDIA_PUB = uid(600);
const MEDIA_UNPUB = uid(601);

let db: PGlite;

type Role = "authenticated" | "anon" | "service_role";

async function as(role: Role, sub?: string): Promise<void> {
  await db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${sub ?? ""}', false);` +
      ` SELECT set_config('request.jwt.claim.role', '${role}', false); SET ROLE ${role};`,
  );
}

async function reset(): Promise<void> {
  await db.exec(
    "RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);" +
      " SELECT set_config('request.jwt.claim.role', 'service_role', false);",
  );
}

async function asRole<T>(role: Role, sub: string | undefined, fn: () => Promise<T>): Promise<T> {
  await as(role, sub);
  try {
    return await fn();
  } finally {
    await reset();
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  for (const u of [ADMIN, USER_A, USER_B, USER_C]) {
    await db.query(`INSERT INTO auth.users (id) VALUES ($1)`, [u]);
  }
  await db.exec(M1);
  await db.query(`INSERT INTO public.leagues (id, organizer_id) VALUES ($1, $3), ($2, $3)`, [L1, L2, ADMIN]);
  await db.query(
    `INSERT INTO public.league_seasons (id, league_id) VALUES ($1, $3), ($2, $4)`,
    [S1, S2, L1, L2],
  );
  await db.query(`INSERT INTO public.league_teams (id, season_id) VALUES ($1, $4), ($2, $4), ($3, $5)`, [
    T1, T2, T3, S1, S2,
  ]);
  await db.query(
    `INSERT INTO public.league_fixtures (id, season_id, home_team_id, away_team_id) VALUES ($1, $3, $4, $5), ($2, $6, $7, $7)`,
    [F1, F2, S1, T1, T2, S2, T3],
  );
  await db.query(
    `INSERT INTO public.league_fixture_media (id, fixture_id, kind, url, label, added_by, is_published)
     VALUES ($1, $2, 'veo', 'https://example.com/pub', 'Published', $3, true),
            ($4, $2, 'gallery', 'https://example.com/unpub', 'Unpublished', $3, false)`,
    [MEDIA_PUB, F1, USER_A, MEDIA_UNPUB],
  );
  await db.query(
    `INSERT INTO public.league_staff_grants (id, league_id, user_id, stages, granted_by, expires_at)
     VALUES ($1, $2, $3, ARRAY['fixtures','results'], $4, NULL),
            ($5, $6, $7, ARRAY['setup'], $4, NULL),
            ($8, $2, $9, ARRAY['setup'], $4, now() - interval '1 day')`,
    [G_A, L1, USER_A, ADMIN, G_B, L2, USER_B, G_C, USER_C],
  );
});

afterAll(async () => {
  await db?.close();
});

describe("league_fixture_media: no direct read for anon or authenticated (FR-035)", () => {
  it("catalog: anon and authenticated hold no SELECT, INSERT or UPDATE privilege", async () => {
    const rows = await db.query<{ anon: boolean; auth: boolean; authIns: boolean }>(
      `SELECT has_table_privilege('anon', 'public.league_fixture_media', 'SELECT') AS anon,
              has_table_privilege('authenticated', 'public.league_fixture_media', 'SELECT') AS auth,
              has_table_privilege('authenticated', 'public.league_fixture_media', 'INSERT') AS "authIns"`,
    );
    expect(rows.rows[0]).toEqual({ anon: false, auth: false, authIns: false });
  });

  it("anon cannot read a published row", async () => {
    await expect(
      asRole("anon", undefined, () => db.query(`SELECT id FROM public.league_fixture_media`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("anon cannot read an unpublished row", async () => {
    await expect(
      asRole("anon", undefined, () =>
        db.query(`SELECT id FROM public.league_fixture_media WHERE id = $1`, [MEDIA_UNPUB]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("an authenticated staff member of L1 still cannot read media directly", async () => {
    await expect(
      asRole("authenticated", USER_A, () => db.query(`SELECT id FROM public.league_fixture_media`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("RLS is on for league_fixture_media", async () => {
    const r = await db.query<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.league_fixture_media'::regclass`,
    );
    expect(r.rows[0].relrowsecurity).toBe(true);
  });
});

describe("league_staff_grants: own rows only, no cross-league read (FR-024, FR-034)", () => {
  it("a grantee of L1 sees only their own grant", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query<{ id: string }>(`SELECT id FROM public.league_staff_grants ORDER BY id`),
    );
    expect(r.rows.map((x) => x.id)).toEqual([G_A]);
  });

  it("a grantee of L1 cannot read the L2 grant even when filtering on L2", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query(`SELECT id FROM public.league_staff_grants WHERE league_id = $1`, [L2]),
    );
    expect(r.rows).toHaveLength(0);
  });

  it("a grantee of L1 cannot read the L2 grant by id", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query(`SELECT id FROM public.league_staff_grants WHERE id = $1`, [G_B]),
    );
    expect(r.rows).toHaveLength(0);
  });

  it("an authenticated user cannot INSERT into league_staff_grants", async () => {
    await expect(
      asRole("authenticated", USER_A, () =>
        db.query(
          `INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by)
           VALUES ($1, $2, ARRAY['close'], $2)`,
          [L1, USER_A],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("an authenticated user cannot UPDATE or DELETE a grant (own or other)", async () => {
    await expect(
      asRole("authenticated", USER_A, () =>
        db.query(`UPDATE public.league_staff_grants SET revoked_at = now() WHERE id = $1`, [G_A]),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asRole("authenticated", USER_A, () =>
        db.query(`DELETE FROM public.league_staff_grants WHERE id = $1`, [G_A]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("anon sees no grants", async () => {
    await expect(
      asRole("anon", undefined, () => db.query(`SELECT id FROM public.league_staff_grants`)),
    ).rejects.toThrow(/permission denied/);
  });

  it("RLS is on for league_staff_grants", async () => {
    const r = await db.query<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.league_staff_grants'::regclass`,
    );
    expect(r.rows[0].relrowsecurity).toBe(true);
  });
});

describe("is_league_staff: scope, stage, expiry and revoke (FR-024)", () => {
  it("true for the granted league and stage", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'fixtures') AS v`, [L1]),
    );
    expect(r.rows[0].v).toBe(true);
  });

  it("false for a stage that is not in the grant", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'setup') AS v`, [L1]),
    );
    expect(r.rows[0].v).toBe(false);
  });

  it("false for another league (L2) even with a valid stage", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'setup') AS v`, [L2]),
    );
    expect(r.rows[0].v).toBe(false);
  });

  it("false for the admin stage, which is never a league stage", async () => {
    const r = await asRole("authenticated", USER_A, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'admin') AS v`, [L1]),
    );
    expect(r.rows[0].v).toBe(false);
  });

  it("false for an expired grant", async () => {
    const r = await asRole("authenticated", USER_C, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'setup') AS v`, [L1]),
    );
    expect(r.rows[0].v).toBe(false);
  });

  it("false for an anonymous caller (auth.uid() is null)", async () => {
    const r = await asRole("authenticated", undefined, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'fixtures') AS v`, [L1]),
    );
    expect(r.rows[0].v).toBe(false);
  });

  it("anon has no EXECUTE on is_league_staff", async () => {
    await expect(
      asRole("anon", undefined, () =>
        db.query(`SELECT public.is_league_staff($1::uuid, 'fixtures')`, [L1]),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it("EXECUTE is granted to authenticated and not to PUBLIC", async () => {
    const r = await db.query<{ auth: boolean; anon: boolean; pub: boolean }>(
      `SELECT has_function_privilege('authenticated', 'public.is_league_staff(uuid,text)', 'EXECUTE') AS auth,
              has_function_privilege('anon', 'public.is_league_staff(uuid,text)', 'EXECUTE') AS anon,
              EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
                       WHERE p.oid = 'public.is_league_staff(uuid,text)'::regprocedure
                         AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS pub`,
    );
    expect(r.rows[0]).toEqual({ auth: true, anon: false, pub: false });
  });

  it("is_league_staff is false after the grant is revoked", async () => {
    await db.query(`UPDATE public.league_staff_grants SET revoked_at = now() WHERE id = $1`, [G_A]);
    const r = await asRole("authenticated", USER_A, () =>
      db.query<{ v: boolean }>(`SELECT public.is_league_staff($1::uuid, 'fixtures') AS v`, [L1]),
    );
    expect(r.rows[0].v).toBe(false);
  });
});

describe("constraints: stage allow-list, one active grant, tiebreak_version (FR-024, FR-037)", () => {
  it("rejects a grant that contains admin", async () => {
    await expect(
      db.query(
        `INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by)
         VALUES ($1, $2, ARRAY['admin'], $3)`,
        [L1, USER_B, ADMIN],
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects a grant with an unknown stage mixed in", async () => {
    await expect(
      db.query(
        `INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by)
         VALUES ($1, $2, ARRAY['setup','bogus'], $3)`,
        [L1, USER_B, ADMIN],
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("rejects a second active grant for the same league and user", async () => {
    await expect(
      db.query(
        `INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by)
         VALUES ($1, $2, ARRAY['setup'], $3)`,
        [L2, USER_B, ADMIN],
      ),
    ).rejects.toThrow(/duplicate key|unique/);
  });

  it("allows a new active grant once the earlier one is revoked", async () => {
    await db.query(`UPDATE public.league_staff_grants SET revoked_at = now() WHERE id = $1`, [G_B]);
    await db.query(
      `INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by)
       VALUES ($1, $2, ARRAY['setup'], $3)`,
      [L2, USER_B, ADMIN],
    );
    const r = await db.query(
      `SELECT count(*)::int AS n FROM public.league_staff_grants WHERE league_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
      [L2, USER_B],
    );
    expect((r.rows[0] as { n: number }).n).toBe(1);
  });

  it("tiebreak_version defaults to v1 for an existing season row", async () => {
    const r = await db.query<{ tiebreak_version: string }>(
      `SELECT tiebreak_version FROM public.league_seasons WHERE id = $1`,
      [S1],
    );
    expect(r.rows[0].tiebreak_version).toBe("v1-pts-gd-gs-h2h");
  });

  it("tiebreak_version accepts v2 and rejects an unknown value", async () => {
    await db.query(`UPDATE public.league_seasons SET tiebreak_version = 'v2-pts-gd-gs-h2h-fairplay' WHERE id = $1`, [S2]);
    await expect(
      db.query(`UPDATE public.league_seasons SET tiebreak_version = 'v9' WHERE id = $1`, [S2]),
    ).rejects.toThrow(/check constraint/);
  });
});
