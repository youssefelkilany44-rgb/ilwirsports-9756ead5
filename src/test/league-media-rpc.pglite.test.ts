/**
 * Spec 024 T035 (US5, FR-031, FR-032, FR-035): league media RPCs executed in PGlite.
 *
 * The real M1 and M3 migrations run on minimal stand-in tables. PGlite is local evidence only: it does not
 * touch the target database, and the owner-gated apply (T055) is still required.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { validateLeagueMediaUrl } from "@/lib/leagues/media-url";

const M1 = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026140000_league_phase_a_foundation.sql"),
  "utf8",
);
const M3 = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026140200_league_fixture_media_rpcs.sql"),
  "utf8",
);

// Stand-in schema: the columns the media RPCs and M1 read. Mirrors the live shapes used here.
const BASE_SCHEMA = `
  DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE TYPE public.league_status AS ENUM ('draft','open','active','completed');
  CREATE TYPE public.league_season_status AS ENUM ('draft','open','active','completed');
  CREATE TYPE public.competition_review_status AS ENUM ('pending_review','approved','rejected');
  CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','tournament_manager','super_admin');
  CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, PRIMARY KEY (user_id, role));
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
    $$;
  CREATE TABLE public.leagues (
    id uuid PRIMARY KEY, name text NOT NULL DEFAULT 'League',
    status public.league_status NOT NULL DEFAULT 'open',
    review_status public.competition_review_status NOT NULL DEFAULT 'approved'
  );
  CREATE TABLE public.league_seasons (
    id uuid PRIMARY KEY, league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
    name text NOT NULL DEFAULT 'Season', status public.league_season_status NOT NULL DEFAULT 'open'
  );
  CREATE TABLE public.league_fixtures (
    id uuid PRIMARY KEY, season_id uuid NOT NULL REFERENCES public.league_seasons(id) ON DELETE CASCADE,
    round integer NOT NULL DEFAULT 1
  );
  CREATE TABLE public.admin_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, actor_email text,
    action text NOT NULL, resource_type text NOT NULL, resource_id text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
  );
  GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
  GRANT SELECT ON public.leagues, public.league_seasons, public.league_fixtures TO anon, authenticated;
`;

// Users (auth.users rows). Grants and roles are inserted by the superuser below.
const U_STAFF = "a1111111-1111-4111-8111-111111111111"; // media grant on LEAGUE
const U_RESULTS = "a2222222-2222-4222-8222-222222222222"; // grant on LEAGUE for results only
const U_OTHER_LEAGUE = "a3333333-3333-4333-8333-333333333333"; // media grant on LEAGUE_OTHER only
const U_REVOKED = "a4444444-4444-4444-8444-444444444444"; // media grant, revoked
const U_EXPIRED = "a5555555-5555-4555-8555-555555555555"; // media grant, expired
const U_ADMIN = "a6666666-6666-4666-8666-666666666666"; // user_roles admin
const U_TM = "a7777777-7777-4777-8777-777777777777"; // user_roles tournament_manager
const U_NONE = "a8888888-8888-4888-8888-888888888888"; // signed in, no grant, no role

// Leagues, seasons and fixtures. Each visibility case has its own league or season.
const LEAGUE = "11111111-1111-4111-8111-111111111111"; // approved, open
const SEASON = "21111111-1111-4111-8111-111111111111";
const FIXTURE = "31111111-1111-4111-8111-111111111111";
const LEAGUE_OTHER = "12222222-2222-4222-8222-222222222222"; // approved, open
const SEASON_OTHER = "22222222-2222-4222-8222-222222222222";
const FIXTURE_OTHER = "32222222-2222-4222-8222-222222222222";
const LEAGUE_PENDING = "13333333-3333-4333-8333-333333333333"; // review pending_review
const SEASON_PENDING = "23333333-3333-4333-8333-333333333333";
const FIXTURE_PENDING = "33333333-3333-4333-8333-333333333333";
const LEAGUE_DRAFT = "14444444-4444-4444-8444-444444444444"; // league status draft
const SEASON_LEAGUE_DRAFT = "24444444-4444-4444-8444-444444444444";
const FIXTURE_LEAGUE_DRAFT = "34444444-4444-4444-8444-444444444444";
const LEAGUE_SEASON_DRAFT = "15555555-5555-4555-8555-555555555555"; // league open, season draft
const SEASON_DRAFT = "25555555-5555-4555-8555-555555555555";
const FIXTURE_SEASON_DRAFT = "35555555-5555-4555-8555-555555555555";

const LONG_URL = "https://youtube.com/watch?v=" + "a".repeat(2048);

type Role = "authenticated" | "anon";

let db: PGlite;

/** Runs one statement as a caller: the JWT subject is set, the role is switched, and both are reset after. */
async function call(uid: string | null, sql: string, params: unknown[] = [], role: Role = "authenticated") {
  await db.exec(`SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid ?? ""]);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec("RESET ROLE");
    await db.query("SELECT set_config('request.jwt.claim.sub', '', false)");
  }
}

/** Resolves to the error a refused call raised; fails the test if the call succeeds. */
async function refusedWith(p: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await p;
  } catch (e) {
    const err = e as { code?: string; message: string };
    return { code: err.code, message: err.message };
  }
  throw new Error("expected the call to be refused, but it succeeded");
}

async function addAs(uid: string | null, fixture: string, url: string, label = "Full match", kind = "full_match") {
  const r = await call(uid, "SELECT public.staff_add_league_fixture_media($1::uuid, $2::text, $3::text, $4::text) AS id", [
    fixture,
    kind,
    url,
    label,
  ]);
  return (r.rows[0] as { id: string }).id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  await db.exec(M1);
  await db.exec(M3);

  const users = [U_STAFF, U_RESULTS, U_OTHER_LEAGUE, U_REVOKED, U_EXPIRED, U_ADMIN, U_TM, U_NONE];
  for (const id of users) {
    await db.query("INSERT INTO auth.users (id, email) VALUES ($1, $2)", [id, `${id.slice(0, 8)}@example.test`]);
  }
  await db.query(
    `INSERT INTO public.leagues (id, name, status, review_status) VALUES
       ($1, 'Lions League', 'open', 'approved'),
       ($2, 'Other League', 'open', 'approved'),
       ($3, 'Pending League', 'open', 'pending_review'),
       ($4, 'Draft League', 'draft', 'approved'),
       ($5, 'Draft Season League', 'open', 'approved')`,
    [LEAGUE, LEAGUE_OTHER, LEAGUE_PENDING, LEAGUE_DRAFT, LEAGUE_SEASON_DRAFT],
  );
  await db.query(
    `INSERT INTO public.league_seasons (id, league_id, status) VALUES
       ($1, $2, 'open'), ($3, $4, 'open'), ($5, $6, 'open'), ($7, $8, 'open'), ($9, $10, 'draft')`,
    [SEASON, LEAGUE, SEASON_OTHER, LEAGUE_OTHER, SEASON_PENDING, LEAGUE_PENDING, SEASON_LEAGUE_DRAFT, LEAGUE_DRAFT, SEASON_DRAFT, LEAGUE_SEASON_DRAFT],
  );
  await db.query(
    `INSERT INTO public.league_fixtures (id, season_id) VALUES
       ($1, $2), ($3, $4), ($5, $6), ($7, $8), ($9, $10)`,
    [FIXTURE, SEASON, FIXTURE_OTHER, SEASON_OTHER, FIXTURE_PENDING, SEASON_PENDING, FIXTURE_LEAGUE_DRAFT, SEASON_LEAGUE_DRAFT, FIXTURE_SEASON_DRAFT, SEASON_DRAFT],
  );
  await db.query(
    `INSERT INTO public.user_roles (user_id, role) VALUES ($1, 'admin'), ($2, 'tournament_manager')`,
    [U_ADMIN, U_TM],
  );
  // Grants: granted_by is the admin. Revoked and expired rows are kept to prove they are refused.
  await db.query(
    `INSERT INTO public.league_staff_grants (league_id, user_id, stages, granted_by, expires_at, revoked_at) VALUES
       ($1, $2, ARRAY['media'], $3, NULL, NULL),
       ($1, $4, ARRAY['results'], $3, NULL, NULL),
       ($5, $6, ARRAY['media'], $3, NULL, NULL),
       ($1, $7, ARRAY['media'], $3, NULL, now()),
       ($1, $8, ARRAY['media'], $3, now() - interval '1 day', NULL)`,
    [LEAGUE, U_STAFF, U_ADMIN, U_RESULTS, LEAGUE_OTHER, U_OTHER_LEAGUE, U_REVOKED, U_EXPIRED],
  );
});

afterAll(async () => {
  await db?.close();
});

describe("staff_add_league_fixture_media: who may add (FR-035)", () => {
  it("a league media grant may add a link, and added_by is the caller", async () => {
    const id = await addAs(U_STAFF, FIXTURE, "https://www.youtube.com/watch?v=abc");
    const row = await db.query<{ added_by: string; kind: string; url: string; label: string }>(
      "SELECT added_by, kind, url, label FROM public.league_fixture_media WHERE id = $1",
      [id],
    );
    expect(row.rows[0]).toEqual({
      added_by: U_STAFF,
      kind: "full_match",
      url: "https://www.youtube.com/watch?v=abc",
      label: "Full match",
    });
  });

  it("ILWIR admin may add", async () => {
    await expect(addAs(U_ADMIN, FIXTURE, "https://youtu.be/admin1", "Admin cut")).resolves.toEqual(expect.any(String));
  });

  it("tournament_manager may add", async () => {
    await expect(addAs(U_TM, FIXTURE, "https://youtu.be/tm1", "TM cut")).resolves.toEqual(expect.any(String));
  });

  it("a results-only grant on the same league is refused", async () => {
    const err = await refusedWith(addAs(U_RESULTS, FIXTURE, "https://youtu.be/r1"));
    expect(err.code).toBe("42501");
    expect(err.message).toMatch(/forbidden/);
  });

  it("a media grant on another league does not open this league's fixture", async () => {
    const err = await refusedWith(addAs(U_OTHER_LEAGUE, FIXTURE, "https://youtu.be/o1"));
    expect(err.code).toBe("42501");
  });

  it("a revoked grant is refused", async () => {
    expect((await refusedWith(addAs(U_REVOKED, FIXTURE, "https://youtu.be/rev"))).code).toBe("42501");
  });

  it("an expired grant is refused", async () => {
    expect((await refusedWith(addAs(U_EXPIRED, FIXTURE, "https://youtu.be/exp"))).code).toBe("42501");
  });

  it("a signed-in user with no grant and no role is refused", async () => {
    expect((await refusedWith(addAs(U_NONE, FIXTURE, "https://youtu.be/none"))).code).toBe("42501");
  });

  it("an anonymous caller is refused", async () => {
    expect((await refusedWith(addAs(null, FIXTURE, "https://youtu.be/anon"))).code).toBe("42501");
  });

  it("the anon role cannot execute the staff RPC at all", async () => {
    const err = await refusedWith(
      call(U_STAFF, "SELECT public.staff_add_league_fixture_media($1::uuid, 'veo', 'https://youtu.be/anon-role', 'Label')", [FIXTURE], "anon"),
    );
    expect(err.code).toBe("42501");
    expect(err.message).toMatch(/permission denied/i);
  });
});

describe("staff_add_league_fixture_media: what may be stored (FR-031, FR-032)", () => {
  it("refuses http", async () => {
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "http://youtube.com/x"))).code).toBe("22023");
  });

  it("refuses a host off the allow-list, including a look-alike suffix", async () => {
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "https://vimeo.com/x"))).code).toBe("22023");
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "https://youtube.com.evil.com/x"))).code).toBe("22023");
  });

  it("refuses credentials in the URL", async () => {
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "https://user:pw@youtube.com/x"))).code).toBe("22023");
  });

  it("refuses a URL over 2048 characters", async () => {
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, LONG_URL))).code).toBe("22023");
  });

  it("refuses a label that is empty or over 60 characters", async () => {
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "https://youtu.be/l1", "   "))).code).toBe("22023");
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "https://youtu.be/l2", "x".repeat(61)))).code).toBe("22023");
  });

  it("refuses a kind outside full_match, veo, gallery", async () => {
    expect((await refusedWith(addAs(U_STAFF, FIXTURE, "https://youtu.be/k1", "Label", "highlights"))).code).toBe("22023");
  });

  it("refuses a fixture that does not exist", async () => {
    const err = await refusedWith(addAs(U_ADMIN, "99999999-9999-4999-8999-999999999999", "https://youtu.be/nf"));
    expect(err.code).toBe("P0002");
  });
});

describe("staff_add_league_fixture_media: audit (FR-035)", () => {
  it("writes an audit row for each add, with the resource id and the url", async () => {
    const id = await addAs(U_ADMIN, FIXTURE_OTHER, "https://photos.app.goo.gl/album1", "Gallery", "gallery");
    const audit = await db.query<{ action: string; resource_type: string; actor_id: string; metadata: { url: string } }>(
      "SELECT action, resource_type, actor_id, metadata FROM public.admin_audit_log WHERE resource_id = $1",
      [id],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({
      action: "league_fixture_media.add",
      resource_type: "league_fixture_media",
      actor_id: U_ADMIN,
    });
    expect(audit.rows[0].metadata.url).toBe("https://photos.app.goo.gl/album1");
  });
});

describe("staff_remove_league_fixture_media (FR-035)", () => {
  it("a staff member removes a link and an audit row records the reason", async () => {
    const id = await addAs(U_STAFF, FIXTURE, "https://youtu.be/to-remove", "Remove me");
    await call(U_STAFF, "SELECT public.staff_remove_league_fixture_media($1::uuid, $2::text)", [
      id,
      "Wrong fixture linked",
    ]);
    const left = await db.query("SELECT 1 FROM public.league_fixture_media WHERE id = $1", [id]);
    expect(left.rows).toHaveLength(0);
    const audit = await db.query<{ action: string; metadata: { reason: string } }>(
      "SELECT action, metadata FROM public.admin_audit_log WHERE resource_id = $1 AND action = 'league_fixture_media.remove'",
      [id],
    );
    expect(audit.rows[0]?.metadata.reason).toBe("Wrong fixture linked");
  });

  it("refuses a reason shorter than 8 characters and keeps the row", async () => {
    const id = await addAs(U_STAFF, FIXTURE, "https://youtu.be/keep-me", "Keep me");
    expect((await refusedWith(call(U_STAFF, "SELECT public.staff_remove_league_fixture_media($1::uuid, $2::text)", [id, "oops"]))).code).toBe("22023");
    const still = await db.query("SELECT 1 FROM public.league_fixture_media WHERE id = $1", [id]);
    expect(still.rows).toHaveLength(1);
  });

  it("refuses a caller without the media stage", async () => {
    const id = await addAs(U_STAFF, FIXTURE, "https://youtu.be/guarded", "Guarded");
    expect(
      (await refusedWith(call(U_RESULTS, "SELECT public.staff_remove_league_fixture_media($1::uuid, $2::text)", [id, "a valid reason"]))).code,
    ).toBe("42501");
  });
});

describe("list_public_league_fixture_media: the public projection (FR-035, FR-034)", () => {
  it("returns only kind, url and label, and never added_by, for an anonymous caller", async () => {
    await addAs(U_ADMIN, FIXTURE, "https://youtube.com/watch?v=public1", "Public cut", "veo");
    const r = await call(null, "SELECT * FROM public.list_public_league_fixture_media($1::uuid)", [FIXTURE], "anon");
    expect(r.fields.map((f) => f.name)).toEqual(["kind", "url", "label"]);
    expect(r.rows.length).toBeGreaterThan(0);
    for (const row of r.rows) {
      expect(Object.keys(row as object).sort()).toEqual(["kind", "label", "url"]);
    }
  });

  it("is readable by a signed-in user too", async () => {
    const r = await call(U_NONE, "SELECT * FROM public.list_public_league_fixture_media($1::uuid)", [FIXTURE]);
    expect(r.rows.length).toBeGreaterThan(0);
  });

  it("returns nothing for a fixture whose season is still a draft", async () => {
    await addAs(U_ADMIN, FIXTURE_SEASON_DRAFT, "https://youtu.be/hidden-season", "Hidden");
    const r = await call(null, "SELECT * FROM public.list_public_league_fixture_media($1::uuid)", [FIXTURE_SEASON_DRAFT], "anon");
    expect(r.rows).toHaveLength(0);
  });

  it("returns nothing for a league awaiting approval", async () => {
    await addAs(U_ADMIN, FIXTURE_PENDING, "https://youtu.be/pending", "Pending");
    const r = await call(null, "SELECT * FROM public.list_public_league_fixture_media($1::uuid)", [FIXTURE_PENDING], "anon");
    expect(r.rows).toHaveLength(0);
  });

  it("returns nothing for a league whose status is draft", async () => {
    await addAs(U_ADMIN, FIXTURE_LEAGUE_DRAFT, "https://youtu.be/draft", "Draft");
    const r = await call(null, "SELECT * FROM public.list_public_league_fixture_media($1::uuid)", [FIXTURE_LEAGUE_DRAFT], "anon");
    expect(r.rows).toHaveLength(0);
  });

  it("returns nothing for a row that is not published", async () => {
    const id = await addAs(U_ADMIN, FIXTURE_OTHER, "https://youtu.be/unpublished", "Unpublished");
    await db.query("UPDATE public.league_fixture_media SET is_published = false WHERE id = $1", [id]);
    const r = await call(null, "SELECT * FROM public.list_public_league_fixture_media($1::uuid)", [FIXTURE_OTHER], "anon");
    expect(r.rows.map((x) => (x as { url: string }).url)).not.toContain("https://youtu.be/unpublished");
  });
});

describe("list_league_fixture_media_staff (FR-035)", () => {
  it("a media grant lists the fixture's links without added_by", async () => {
    const r = await call(U_STAFF, "SELECT * FROM public.list_league_fixture_media_staff($1::uuid)", [FIXTURE]);
    expect(r.fields.map((f) => f.name)).toEqual(["id", "kind", "url", "label", "created_at"]);
    expect(r.rows.length).toBeGreaterThan(0);
  });

  it("a signed-in user without the stage gets no rows, or a refusal", async () => {
    const err = await refusedWith(call(U_NONE, "SELECT * FROM public.list_league_fixture_media_staff($1::uuid)", [FIXTURE]));
    expect(err.code).toBe("42501");
  });
});

describe("direct table access is closed (FR-035)", () => {
  it("anon cannot read the media table directly", async () => {
    const err = await refusedWith(call(null, "SELECT count(*) FROM public.league_fixture_media", [], "anon"));
    expect(err.code).toBe("42501");
  });

  it("authenticated cannot insert into the media table directly", async () => {
    const err = await refusedWith(
      call(U_ADMIN, "INSERT INTO public.league_fixture_media (fixture_id, kind, url, label, added_by) VALUES ($1, 'veo', 'https://youtu.be/x', 'x', $2)", [FIXTURE, U_ADMIN]),
    );
    expect(err.code).toBe("42501");
  });
});

describe("TypeScript validator and SQL RPC agree on the same URLs (T004 parity)", () => {
  const ACCEPT = [
    "https://youtube.com/watch?v=1",
    "https://www.youtube.com/watch?v=2",
    "https://m.youtube.com/watch?v=3",
    "https://youtu.be/abc",
    "https://photos.app.goo.gl/album",
    "https://photos.google.com/share/xyz",
    "HTTPS://YOUTUBE.COM/upper",
    "https://YouTube.com/mixed-case-host",
    "https://youtube.com:8443/explicit-port",
    "  https://youtu.be/trimmed  ",
    // WHATWG treats a backslash as a path delimiter for https, so the host is youtube.com.
    "https://youtube.com\\@evil.example/x",
  ];
  const REFUSE = [
    "http://youtube.com/x",
    "https://vimeo.com/x",
    "https://youtube.com.evil.example/x",
    "https://user@youtube.com/x",
    "https://user:pw@youtube.com/x",
    "https://evil.example?x=youtube.com",
    "https://evil.example#youtube.com",
    "https://youtube.com.",
    "https://",
    "https:///x",
    "javascript:alert(1)",
    "ftp://youtube.com/x",
    "not a url",
    "",
  ];

  it.each(ACCEPT.map((u) => [u]))("accepts %s in both", async (url) => {
    expect(validateLeagueMediaUrl({ url, label: "Parity", kind: "full_match" }).ok).toBe(true);
    await expect(addAs(U_ADMIN, FIXTURE_OTHER, url, "Parity")).resolves.toEqual(expect.any(String));
  });

  it.each(REFUSE.map((u) => [u]))("refuses %j in both", async (url) => {
    expect(validateLeagueMediaUrl({ url, label: "Parity", kind: "full_match" }).ok).toBe(false);
    expect((await refusedWith(addAs(U_ADMIN, FIXTURE_OTHER, url, "Parity"))).code).toBe("22023");
  });
});
