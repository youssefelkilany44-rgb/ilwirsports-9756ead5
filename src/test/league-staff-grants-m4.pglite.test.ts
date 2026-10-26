/**
 * Spec 024 T039 (M4) — league staff grant RPCs, executed in PGlite.
 *
 * What is REAL: the M1 foundation migration and the M4 migration, executed as written.
 * What is STUBBED: auth.uid() reads a session setting; has_role reads a small user_roles table
 * (same stand-in shape as 022-c3-league-lifecycle.pglite.test.ts); auth.users, leagues,
 * league_seasons and league_fixtures are minimal tables with only the columns the migrations touch.
 * No live database is touched.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const M1 = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026140000_league_phase_a_foundation.sql"),
  "utf8",
);
const M4 = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026140300_league_staff_grants_rpcs.sql"),
  "utf8",
);

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const LEAGUE_1 = "11111111-1111-4111-8111-111111111111";
const LEAGUE_2 = "22222222-2222-4222-8222-222222222222";
const SEASON_1 = "33333333-3333-4333-8333-333333333333";
const GHOST_LEAGUE = "44444444-4444-4444-8444-444444444444";
const GHOST_USER = "55555555-5555-4555-8555-555555555555";
const REASON_OK = "Stepped down from the committee";

const BASE_SCHEMA = `
  DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE TYPE public.app_role AS ENUM ('admin', 'user');
  CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    $$;
  CREATE TABLE public.leagues (id uuid PRIMARY KEY);
  CREATE TABLE public.league_seasons (
    id uuid PRIMARY KEY,
    league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE
  );
  CREATE TABLE public.league_fixtures (id uuid PRIMARY KEY);
  CREATE TABLE public.admin_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL,
    actor_email text,
    action text NOT NULL,
    resource_type text NOT NULL,
    resource_id text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
`;

let db: PGlite;

/** Runs a statement as a signed-in user (or as the service/owner role when uid is null). */
let currentUser: string | null = null;

async function asUser(uid: string | null): Promise<void> {
  currentUser = uid;
  const sub = uid ? `'${uid}'` : "''";
  await db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub', ${sub}, false);` +
      (uid ? " SET ROLE authenticated;" : ""),
  );
}

/** Resolves to the error message, or null when the statement succeeded. */
async function errorOf(sql: string, params: unknown[] = []): Promise<string | null> {
  try {
    await db.query(sql, params);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Reads as the owner, then restores the caller's session so the next statement runs as before. */
async function grantRows(): Promise<Array<{ id: string; league_id: string; user_id: string; revoked_at: string | null }>> {
  const caller = currentUser;
  await asUser(null);
  const res = await db.query<{ id: string; league_id: string; user_id: string; revoked_at: string | null }>(
    "SELECT id, league_id, user_id, revoked_at FROM public.league_staff_grants ORDER BY created_at, id",
  );
  await asUser(caller);
  return res.rows;
}

async function auditActions(): Promise<string[]> {
  const caller = currentUser;
  await asUser(null);
  const res = await db.query<{ action: string }>("SELECT action FROM public.admin_audit_log ORDER BY created_at, id");
  await asUser(caller);
  return res.rows.map((r) => r.action);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  await db.exec(M1);
  await db.exec(M4);
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${ADMIN}', 'admin@example.test'), ('${STAFF}', 'staff@example.test'), ('${OTHER}', 'other@example.test');
    INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}', 'admin');
    INSERT INTO public.leagues (id) VALUES ('${LEAGUE_1}'), ('${LEAGUE_2}');
    INSERT INTO public.league_seasons (id, league_id) VALUES ('${SEASON_1}', '${LEAGUE_1}');
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

describe("M4 grant_league_staff", () => {
  it("lets an ILWIR admin grant stages for one league and audits the grant", async () => {
    await asUser(ADMIN);
    const res = await db.query<{ id: string }>(
      "SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL) AS id",
      [LEAGUE_1, STAFF, ["setup", "teams"]],
    );
    expect(res.rows[0].id).toMatch(/^[0-9a-f-]{36}$/);

    const rows = await grantRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ league_id: LEAGUE_1, user_id: STAFF, revoked_at: null });
    expect(await auditActions()).toContain("league_staff.grant");
  });

  it("refuses a grant from a non-admin with no row written", async () => {
    await asUser(OTHER);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_2,
      OTHER,
      ["setup"],
    ]);
    expect(err).toMatch(/forbidden/i);
    expect((await grantRows()).filter((r) => r.user_id === OTHER)).toHaveLength(0);
  });

  it("refuses an anonymous caller", async () => {
    await asUser(null);
    await db.exec("SET ROLE anon;");
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_2,
      OTHER,
      ["setup"],
    ]);
    expect(err).not.toBeNull();
    await asUser(null);
  });

  it("never grants the admin stage", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_2,
      OTHER,
      ["setup", "admin"],
    ]);
    expect(err).toMatch(/admin is not a league stage/i);
    expect((await grantRows()).filter((r) => r.league_id === LEAGUE_2)).toHaveLength(0);
  });

  it("refuses an unknown stage key", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_2,
      OTHER,
      ["owner"],
    ]);
    expect(err).toMatch(/unknown stage/i);
  });

  it("refuses an empty stage list", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_2,
      OTHER,
      [],
    ]);
    expect(err).toMatch(/at least one stage/i);
  });

  it("refuses an expiry in the past", async () => {
    await asUser(ADMIN);
    const err = await errorOf(
      "SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], $4::timestamptz)",
      [LEAGUE_2, OTHER, ["setup"], "2000-01-01T00:00:00Z"],
    );
    expect(err).toMatch(/expiry must be in the future/i);
  });

  it("refuses a second active grant for the same league and user", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_1,
      STAFF,
      ["fixtures"],
    ]);
    expect(err).toMatch(/active grant exists/i);
  });

  it("refuses a league that does not exist", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      GHOST_LEAGUE,
      STAFF,
      ["setup"],
    ]);
    expect(err).toMatch(/league not found/i);
  });

  it("refuses a user that does not exist", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_2,
      GHOST_USER,
      ["setup"],
    ]);
    expect(err).toMatch(/user not found/i);
  });
});

describe("M4 revoke_league_staff", () => {
  it("refuses a reason shorter than 8 characters and keeps the grant active", async () => {
    await asUser(ADMIN);
    const [grant] = (await grantRows()).filter((r) => r.league_id === LEAGUE_1 && r.user_id === STAFF);
    const err = await errorOf("SELECT public.revoke_league_staff($1::uuid, $2::text)", [grant.id, "short"]);
    expect(err).toMatch(/reason must be at least 8 characters/i);
    const after = (await grantRows()).find((r) => r.id === grant.id);
    expect(after?.revoked_at).toBeNull();
  });

  it("revokes with a valid reason, audits it, and frees the league and user for a new grant", async () => {
    await asUser(ADMIN);
    const [grant] = (await grantRows()).filter((r) => r.league_id === LEAGUE_1 && r.user_id === STAFF);
    await db.query("SELECT public.revoke_league_staff($1::uuid, $2::text)", [grant.id, REASON_OK]);

    const after = (await grantRows()).find((r) => r.id === grant.id);
    expect(after?.revoked_at).not.toBeNull();
    expect(await auditActions()).toContain("league_staff.revoke");

    const regrant = await errorOf("SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)", [
      LEAGUE_1,
      STAFF,
      ["teams"],
    ]);
    expect(regrant).toBeNull();
  });

  it("refuses to revoke a grant that is already revoked", async () => {
    await asUser(ADMIN);
    const [revoked] = (await grantRows()).filter((r) => r.league_id === LEAGUE_1 && r.user_id === STAFF && r.revoked_at);
    const err = await errorOf("SELECT public.revoke_league_staff($1::uuid, $2::text)", [revoked.id, REASON_OK]);
    expect(err).toMatch(/not found or already revoked/i);
  });

  it("refuses a revoke from a non-admin", async () => {
    await asUser(STAFF);
    const [active] = (await grantRows()).filter((r) => r.revoked_at === null);
    const err = await errorOf("SELECT public.revoke_league_staff($1::uuid, $2::text)", [active.id, REASON_OK]);
    expect(err).toMatch(/forbidden/i);
  });
});

describe("M4 is_league_staff after grant and revoke", () => {
  it("grants the holder only the listed stages on that league", async () => {
    await asUser(ADMIN);
    await db.query(
      "SELECT public.grant_league_staff($1::uuid, $2::uuid, $3::text[], NULL)",
      [LEAGUE_2, OTHER, ["fixtures"]],
    );

    await asUser(OTHER);
    const check = async (league: string, stage: string): Promise<boolean> => {
      const res = await db.query<{ ok: boolean }>("SELECT public.is_league_staff($1::uuid, $2::text) AS ok", [league, stage]);
      return res.rows[0].ok;
    };
    expect(await check(LEAGUE_2, "fixtures")).toBe(true);
    expect(await check(LEAGUE_2, "setup")).toBe(false);
    expect(await check(LEAGUE_1, "fixtures")).toBe(false);
    expect(await check(LEAGUE_2, "admin")).toBe(false);
  });

  it("denies a grant whose expiry has passed (set directly, as the owner)", async () => {
    await asUser(null);
    await db.exec(`UPDATE public.league_staff_grants SET expires_at = now() - interval '1 minute' WHERE user_id = '${OTHER}' AND revoked_at IS NULL`);
    await asUser(OTHER);
    const res = await db.query<{ ok: boolean }>("SELECT public.is_league_staff($1::uuid, 'fixtures') AS ok", [LEAGUE_2]);
    expect(res.rows[0].ok).toBe(false);
    await asUser(null);
    await db.exec(`UPDATE public.league_staff_grants SET expires_at = NULL WHERE user_id = '${OTHER}'`);
  });
});

describe("M4 my_league_staff_grants", () => {
  it("returns only the caller's own grants", async () => {
    await asUser(OTHER);
    const res = await db.query<{ user_id: string }>("SELECT user_id FROM public.my_league_staff_grants()");
    expect(res.rows.length).toBeGreaterThan(0);
    expect(res.rows.every((r) => r.user_id === OTHER)).toBe(true);
  });
});

describe("M4 list_league_staff_grants (ILWIR admin read)", () => {
  it("lists every grant on a league for an admin", async () => {
    await asUser(ADMIN);
    const res = await db.query<{ user_id: string }>(
      "SELECT user_id FROM public.list_league_staff_grants($1::uuid)",
      [LEAGUE_2],
    );
    expect(res.rows.map((r) => r.user_id)).toContain(OTHER);
  });

  it("refuses a non-admin, including a league staff member", async () => {
    await asUser(OTHER);
    const err = await errorOf("SELECT * FROM public.list_league_staff_grants($1::uuid)", [LEAGUE_2]);
    expect(err).toMatch(/forbidden/i);
  });
});

describe("M4 set_league_tiebreak_version (ILWIR only)", () => {
  it("lets an admin set v2 on a season and audits the change", async () => {
    await asUser(ADMIN);
    await db.query("SELECT public.set_league_tiebreak_version($1::uuid, $2::text)", [
      SEASON_1,
      "v2-pts-gd-gs-h2h-fairplay",
    ]);
    await asUser(null);
    const res = await db.query<{ tiebreak_version: string }>(
      "SELECT tiebreak_version FROM public.league_seasons WHERE id = $1",
      [SEASON_1],
    );
    expect(res.rows[0].tiebreak_version).toBe("v2-pts-gd-gs-h2h-fairplay");
    expect(await auditActions()).toContain("league_season.tiebreak_version");
  });

  it("refuses a league staff member (ILWIR-only action)", async () => {
    await asUser(OTHER);
    const err = await errorOf("SELECT public.set_league_tiebreak_version($1::uuid, $2::text)", [
      SEASON_1,
      "v1-pts-gd-gs-h2h",
    ]);
    expect(err).toMatch(/forbidden/i);
  });

  it("refuses a version outside the allow-list", async () => {
    await asUser(ADMIN);
    const err = await errorOf("SELECT public.set_league_tiebreak_version($1::uuid, $2::text)", [
      SEASON_1,
      "v9-made-up",
    ]);
    expect(err).toMatch(/unknown tiebreak version/i);
  });
});

describe("M4 execute privileges", () => {
  const fns = [
    "public.grant_league_staff(uuid, uuid, text[], timestamptz)",
    "public.revoke_league_staff(uuid, text)",
    "public.my_league_staff_grants()",
    "public.list_league_staff_grants(uuid)",
    "public.set_league_tiebreak_version(uuid, text)",
  ];

  it("grants EXECUTE to authenticated only, never to anon or PUBLIC", async () => {
    await asUser(null);
    for (const sig of fns) {
      const res = await db.query<{ anon: boolean; auth: boolean }>(
        `SELECT has_function_privilege('anon', '${sig}', 'EXECUTE') AS anon,
                has_function_privilege('authenticated', '${sig}', 'EXECUTE') AS auth`,
      );
      expect(res.rows[0].anon, `anon on ${sig}`).toBe(false);
      expect(res.rows[0].auth, `authenticated on ${sig}`).toBe(true);
    }
  });
});
