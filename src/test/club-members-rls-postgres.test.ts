import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

/**
 * PR #14 FINAL RLS CLOSURE — REAL PostgreSQL proof that the database boundary
 * enforces the same admission invariant as assertClubOpenForJoin().
 *
 * Before (policy "club_members self join" as of 20260603053807): any
 * authenticated user could INSERT their own club_members row with ANY role
 * into ANY club — a crafted PostgREST INSERT bypassed joinClub() for
 * request/closed clubs and allowed role self-escalation.
 *
 * After (migration 20260924120000, applied VERBATIM from disk below): an
 * ordinary user may directly insert ONLY their own 'member' row into an
 * existing club with join_policy='open' AND is_recruiting. Staff, platform
 * admins, the creator-owner trigger, and the SECURITY DEFINER approval RPC
 * keep their paths.
 *
 * Evidence class: DISPOSABLE_POSTGRES (docker, postgres:16-alpine). Real
 * roles (anon/authenticated/service_role), real RLS (SET ROLE authenticated),
 * real auth.uid() seam (positive-controlled: the suite first proves
 * auth.uid() resolves as the caller, so a DENIED:42501 can only be the
 * policy — never a broken fixture), the REAL join-requests migration (guard
 * trigger + approve_club_join_request) and the REAL hardening migration
 * applied with psql -f. Denials are live 42501 RLS violations, not
 * source-string asserts.
 *
 * Without docker the whole suite describes SKIP loudly — never fake-passes.
 * The PGlite mirror (club-members-rls-pglite.test.ts) re-proves the same
 * matrix on the vendored real engine for LOCAL_RUNTIME.
 */

const CONTAINER = `ilwir-clubrls-p14-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "clubrls_p14_test_pw";

const DOCKER_OK: boolean = (() => {
  try {
    execFileSync("docker", ["info"], { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (!DOCKER_OK) {
  console.warn(
    "[club-members-rls] SKIP: docker CLI/daemon unavailable — no RLS proof ran (see the PGlite mirror).",
  );
}

const JOIN_REQUESTS_MIG = resolve(
  process.cwd(),
  "supabase/migrations/20260831090000_club_join_requests.sql",
);
const HARDENING_MIG = resolve(
  process.cwd(),
  "supabase/migrations/20260924120000_club_members_direct_join_policy_hardening.sql",
);

// Fixed fixtures — readable, collision-free, pairwise disjoint per test.
const OWNER = "11111111-1111-1111-1111-111111111111";
const ALICE = "33333333-3333-3333-3333-333333333333";
const BOB = "44444444-4444-4444-4444-444444444444";
const MALLORY = "55555555-5555-5555-5555-555555555555";
const PLATADMIN = "66666666-6666-6666-6666-666666666666";
const DUP = "77777777-7777-7777-7777-777777777777";
const CLUB_OPEN = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CLUB_OPEN2 = "a0a0a0a0-a0a0-a0a0-a0a0-a0a0a0a0a0a0";
const CLUB_REQUEST = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const CLUB_CLOSED = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const CLUB_NOREC = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const CLUB_NEW = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";

// psql -tAc echoes command tags (DO/SET/INSERT 0 1) for non-SELECT
// statements; only data lines carry proof. Strip the tags, keep the data.
function dataLines(out: string): string {
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !/^(DO|SET|INSERT 0 \d+|UPDATE \d+|DELETE \d+|SELECT \d+)$/.test(l))
    .join("\n");
}

function psql(sql: string, attempts = 5): string {
  for (let i = 0; i < attempts; i++) {
    try {
      return execFileSync(
        "docker",
        ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
        { stdio: "pipe" },
      ).toString("utf8");
    } catch (err) {
      if (i === attempts - 1) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
  throw new Error("psql failed after retries");
}

function query(sql: string): string {
  return dataLines(
    execFileSync(
      "docker",
      ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", sql],
      { stdio: "pipe" },
    )
      .toString("utf8"),
  );
}

function psqlFile(path: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: readFileSync(path, "utf8"), stdio: ["pipe", "pipe", "pipe"] },
  ).toString("utf8");
}

/** Run raw SQL as an ordinary authenticated user (RLS enforced, auth.uid set). */
function asUser(user: string, sql: string): string {
  return query(
    `DO $$ BEGIN PERFORM set_config('ilwir.test_uid', '${user}', false); END $$; ` +
      `SET ROLE authenticated; ${sql}`,
  );
}

/** The exact direct-DB join attempt, classified by live outcome. */
function tryJoin(club: string, user: string, role: string): string {
  return asUser(
    user,
    `SELECT public.try_member_insert('${club}', '${user}', '${role}'::public.club_role);`,
  );
}

function seed(): void {
  psql(`DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);

  // Supabase auth seam: auth.users exists in production; auth.uid() is
  // provided by Supabase and callable by client roles. The grants below are
  // production-faithful — without USAGE on the auth schema the fixture would
  // deny for the wrong reason (proven during development: missing USAGE
  // surfaces as a schema 42501, indistinguishable from a policy denial, so
  // the positive auth.uid() control in the first test pins the plumbing).
  psql(`DROP SCHEMA IF EXISTS auth CASCADE;`);
  psql(`CREATE SCHEMA auth;`);
  psql(`CREATE TABLE auth.users (id uuid PRIMARY KEY);`);
  psql(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('ilwir.test_uid', true), '')::uuid $$;`);
  psql(`GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;`);
  psql(`GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;`);

  // Enum labels verbatim from production (docs/db-dump).
  psql(`DROP TYPE IF EXISTS public.club_role CASCADE;`);
  psql(`CREATE TYPE public.club_role AS ENUM ('owner','admin','member');`);
  psql(`DO $$ BEGIN CREATE TYPE public.app_role AS ENUM
    ('admin','moderator','user','super_admin','store_manager','tournament_manager');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);

  psql(`DROP TABLE IF EXISTS public.club_join_requests;`);
  psql(`DROP TABLE IF EXISTS public.club_members;`);
  psql(`DROP TABLE IF EXISTS public.user_roles;`);
  psql(`DROP TABLE IF EXISTS public.clubs;`);
  psql(`CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, PRIMARY KEY (user_id, role));`);
  // Production-shaped clubs subset: every column the policies, triggers, and
  // helpers below read. join_policy CHECK named exactly as production so the
  // real join-requests migration converges on re-run.
  psql(`CREATE TABLE public.clubs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL, name text NOT NULL,
    owner_id uuid NOT NULL,
    is_public boolean NOT NULL DEFAULT true,
    is_recruiting boolean NOT NULL DEFAULT true,
    join_policy text NOT NULL DEFAULT 'open',
    member_count integer NOT NULL DEFAULT 0,
    CONSTRAINT clubs_join_policy_check CHECK (join_policy IN ('open','request','closed')));`);
  // club_members DDL verbatim from 20260510100008 (auth.users FK included).
  psql(`CREATE TABLE public.club_members (
    id uuid primary key default gen_random_uuid(),
    club_id uuid not null references public.clubs(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    role public.club_role not null default 'member',
    joined_at timestamptz not null default now(),
    unique (club_id, user_id));`);
  psql(`ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;`);
  psql(`ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;`);
  // Wide grants: denials below come from POLICY, never from privilege.
  psql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.clubs TO authenticated;`);
  psql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_members TO authenticated;`);
  psql(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;`);

  // has_role — verbatim production body (docs/db-dump).
  psql(`CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;`);
  // is_club_admin — verbatim 20260616212848 (owner_id OR owner/admin row).
  psql(`CREATE OR REPLACE FUNCTION public.is_club_admin(_club_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = _club_id AND c.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = _club_id
      AND cm.user_id = _user_id AND cm.role IN ('owner','admin')); $$;`);
  // clubs_after_insert + member_count sync — verbatim 20260510145948.
  psql(`CREATE OR REPLACE FUNCTION public.club_members_count_sync()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    BEGIN
      IF (TG_OP = 'INSERT') THEN
        UPDATE public.clubs SET member_count = member_count + 1 WHERE id = NEW.club_id;
      ELSIF (TG_OP = 'DELETE') THEN
        UPDATE public.clubs SET member_count = GREATEST(member_count - 1, 0) WHERE id = OLD.club_id;
      END IF;
      RETURN NULL;
    END $fn$;`);
  psql(`DROP TRIGGER IF EXISTS trg_club_members_count ON public.club_members;`);
  psql(`CREATE TRIGGER trg_club_members_count AFTER INSERT OR DELETE ON public.club_members
    FOR EACH ROW EXECUTE FUNCTION public.club_members_count_sync();`);
  psql(`CREATE OR REPLACE FUNCTION public.clubs_after_insert()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    BEGIN
      INSERT INTO public.club_members(club_id, user_id, role)
      VALUES (NEW.id, NEW.owner_id, 'owner') ON CONFLICT DO NOTHING;
      RETURN NEW;
    END $fn$;`);
  psql(`DROP TRIGGER IF EXISTS trg_clubs_after_insert ON public.clubs;`);
  psql(`CREATE TRIGGER trg_clubs_after_insert AFTER INSERT ON public.clubs
    FOR EACH ROW EXECUTE FUNCTION public.clubs_after_insert();`);

  // REAL join-requests migration: queue table + RLS, guard trigger, approval
  // RPC, recruiting-sync trigger. Applied verbatim — this is the code path the
  // request/closed admissions must keep working through.
  psqlFile(JOIN_REQUESTS_MIG);
  // REAL hardening migration under test — applied verbatim.
  psqlFile(HARDENING_MIG);

  // is_club_member — verbatim 20260510100008 (needed by the clubs read policy).
  psql(`CREATE OR REPLACE FUNCTION public.is_club_member(_club_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.club_members WHERE club_id = _club_id AND user_id = _user_id) $$;`);
  // clubs read — verbatim 20260603053807. Required: PostgREST creates clubs
  // via INSERT...RETURNING, which needs BOTH the INSERT policy (WITH CHECK)
  // and a SELECT policy (USING) for the returned row. Omitting it denies
  // creation for the wrong reason — this pins the production pairing.
  psql(`DROP POLICY IF EXISTS "clubs read" ON public.clubs;`);
  psql(`CREATE POLICY "clubs read" ON public.clubs FOR SELECT TO authenticated
    USING (is_public = true OR owner_id = auth.uid() OR public.is_club_member(id, auth.uid())
      OR public.has_role(auth.uid(), 'admin'::public.app_role));`);
  // clubs insert own — verbatim 20260603053807 (creation path under test).
  psql(`DROP POLICY IF EXISTS "clubs insert own" ON public.clubs;`);
  psql(`CREATE POLICY "clubs insert own" ON public.clubs FOR INSERT TO authenticated
    WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));`);

  // TEST-ONLY probe: SECURITY INVOKER so RLS + auth.uid() evaluate as the
  // calling authenticated user; outcomes classified, never thrown.
  psql(`CREATE OR REPLACE FUNCTION public.try_member_insert(_club uuid, _user uuid, _role public.club_role)
    RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
    BEGIN
      INSERT INTO public.club_members(club_id, user_id, role) VALUES (_club, _user, _role);
      RETURN 'ALLOWED';
    EXCEPTION
      WHEN insufficient_privilege THEN RETURN 'DENIED:' || SQLSTATE;
      WHEN unique_violation THEN RETURN 'DUPLICATE:' || SQLSTATE;
      WHEN foreign_key_violation THEN RETURN 'NOCLUB:' || SQLSTATE;
      WHEN OTHERS THEN RETURN 'ERROR:' || SQLSTATE || ':' || SQLERRM;
    END $$;`);
  psql(`GRANT EXECUTE ON FUNCTION public.try_member_insert(uuid, uuid, public.club_role) TO authenticated;`);

  // Users, one platform admin, and the policy-matrix clubs. Club INSERTs run
  // as postgres here (seed); the member_count/owner bootstrap they fire is
  // itself part of the proof surface (creator-owner flow).
  psql(`INSERT INTO auth.users (id) VALUES
    ('${OWNER}'),('${ALICE}'),('${BOB}'),('${MALLORY}'),('${PLATADMIN}'),('${DUP}');`);
  psql(`INSERT INTO public.user_roles (user_id, role) VALUES ('${PLATADMIN}', 'admin');`);
  psql(`INSERT INTO public.clubs (id, slug, name, owner_id, join_policy) VALUES
    ('${CLUB_OPEN}', 'open-club', 'Open Club', '${OWNER}', 'open'),
    ('${CLUB_OPEN2}', 'open-club-2', 'Open Club 2', '${OWNER}', 'open'),
    ('${CLUB_REQUEST}', 'request-club', 'Request Club', '${OWNER}', 'request'),
    ('${CLUB_CLOSED}', 'closed-club', 'Closed Club', '${OWNER}', 'closed'),
    ('${CLUB_NOREC}', 'quiet-club', 'Quiet Club', '${OWNER}', 'open');`);
  // open + NOT recruiting: recruiting-sync only fires OF join_policy, so a
  // bare is_recruiting update models a club that shut its doors.
  psql(`UPDATE public.clubs SET is_recruiting = false WHERE id = '${CLUB_NOREC}';`);
}

describe.skipIf(!DOCKER_OK)("PR14 RLS closure — club_members direct INSERT (real PostgreSQL)", () => {
  beforeAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* no stale container */
    }
    execFileSync(
      "docker",
      ["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PG_PASSWORD}`, "postgres:16-alpine"],
      { stdio: "pipe" },
    );
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", PG_USER], { stdio: "pipe" });
        if (query("SELECT 1;") === "1") break;
      } catch {
        if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
    // One seed for the whole file: fixtures are pairwise disjoint per test
    // (documented on the UUID block), so no test can pollute another.
    seed();
  }, 180_000);

  afterAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* teardown best-effort */
    }
  }, 60_000);

  it("CONTROL: auth.uid() resolves as the caller, so denials below are policy — never fixture", () => {
    expect(asUser(ALICE, `SELECT auth.uid()::text;`)).toBe(ALICE);
    expect(asUser(MALLORY, `SELECT auth.uid()::text;`)).toBe(MALLORY);
  });

  it("wires exactly one hardened INSERT policy delegating to the canonical helper", () => {
    expect(query(`SELECT count(*) FROM pg_policies
      WHERE schemaname='public' AND tablename='club_members' AND cmd='INSERT';`)).toBe("1");
    expect(query(`SELECT policyname FROM pg_policies
      WHERE schemaname='public' AND tablename='club_members' AND cmd='INSERT';`)).toBe(
      "club_members self join",
    );
    // The policy itself delegates admission to the canonical helper (plus the
    // staff and creator-owner branches) — the invariant text lives in the
    // helper, so assert both halves.
    const check = query(`SELECT with_check FROM pg_policies
      WHERE schemaname='public' AND tablename='club_members' AND policyname='club_members self join';`);
    expect(check).toContain("club_allows_direct_join");
    expect(check).toContain("is_club_admin");
    const helper = query(`SELECT prosrc FROM pg_proc WHERE proname='club_allows_direct_join';`);
    expect(helper).toContain("join_policy");
    expect(helper).toContain("is_recruiting");
  });

  it("OPEN club: ordinary user direct-inserts own member row (joinClub's exact shape)", () => {
    expect(tryJoin(CLUB_OPEN, ALICE, "member")).toBe("ALLOWED");
    expect(query(`SELECT role::text FROM public.club_members
      WHERE club_id='${CLUB_OPEN}' AND user_id='${ALICE}';`)).toBe("member");
  });

  it("REQUEST club: ordinary direct self-join is denied by live RLS", () => {
    expect(tryJoin(CLUB_REQUEST, BOB, "member")).toBe("DENIED:42501");
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_REQUEST}' AND user_id='${BOB}';`)).toBe("0");
  });

  it("CLOSED club: ordinary direct self-join is denied by live RLS", () => {
    expect(tryJoin(CLUB_CLOSED, ALICE, "member")).toBe("DENIED:42501");
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_CLOSED}' AND user_id='${ALICE}';`)).toBe("0");
  });

  it("NOT RECRUITING open-policy club: ordinary direct self-join is denied", () => {
    expect(query(`SELECT join_policy || ':' || is_recruiting::text FROM public.clubs WHERE id='${CLUB_NOREC}';`)).toBe(
      "open:false",
    );
    expect(tryJoin(CLUB_NOREC, BOB, "member")).toBe("DENIED:42501");
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_NOREC}' AND user_id='${BOB}';`)).toBe("0");
  });

  it("SELF-ESCALATION: ordinary user cannot direct-insert admin or owner rows", () => {
    expect(tryJoin(CLUB_OPEN, MALLORY, "admin")).toBe("DENIED:42501");
    expect(tryJoin(CLUB_OPEN, MALLORY, "owner")).toBe("DENIED:42501");
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_OPEN}' AND user_id='${MALLORY}';`)).toBe("0");
  });

  it("OTHER USER: inserting another person's row is denied", () => {
    // Explicit other-user shape: caller MALLORY, row for BOB, open club.
    expect(
      asUser(MALLORY, `SELECT public.try_member_insert('${CLUB_OPEN}', '${BOB}', 'member'::public.club_role);`),
    ).toBe("DENIED:42501");
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_OPEN}' AND user_id='${BOB}';`)).toBe("0");
  });

  it("STAFF PATHS PRESERVED: club owner and platform admin can still place members", () => {
    // Club owner adds ALICE to the REQUEST club directly (member-management).
    expect(
      asUser(OWNER, `SELECT public.try_member_insert('${CLUB_REQUEST}', '${ALICE}', 'member'::public.club_role);`),
    ).toBe("ALLOWED");
    // Platform admin adds BOB to the CLOSED club directly.
    expect(
      asUser(PLATADMIN, `SELECT public.try_member_insert('${CLUB_CLOSED}', '${BOB}', 'member'::public.club_role);`),
    ).toBe("ALLOWED");
  });

  it("REQUEST APPROVAL: pending request + owner approve RPC creates membership atomically; stranger approve refused", () => {
    // BOB asks (real queue INSERT policy + real guard trigger).
    expect(
      asUser(BOB, `INSERT INTO public.club_join_requests (club_id, user_id) VALUES ('${CLUB_REQUEST}', '${BOB}') RETURNING status;`),
    ).toBe("pending");
    const req = query(`SELECT id::text FROM public.club_join_requests
      WHERE club_id='${CLUB_REQUEST}' AND user_id='${BOB}';`);
    // Stranger approval is refused by the REAL RPC — authority intact.
    let refused = "";
    try {
      asUser(MALLORY, `SELECT public.approve_club_join_request('${req}');`);
    } catch (e: unknown) {
      refused = String((e as Error)?.message ?? e);
    }
    expect(refused).toMatch(/Only the club owner/);
    // Owner approval creates the member row AND settles the request.
    asUser(OWNER, `SELECT public.approve_club_join_request('${req}');`);
    expect(query(`SELECT role::text FROM public.club_members
      WHERE club_id='${CLUB_REQUEST}' AND user_id='${BOB}';`)).toBe("member");
    expect(query(`SELECT status FROM public.club_join_requests WHERE id='${req}';`)).toBe("approved");
  });

  it("CLUB CREATION: creator becomes owner exactly once via trigger", () => {
    const id = asUser(
      MALLORY,
      `INSERT INTO public.clubs (id, slug, name, owner_id, join_policy) VALUES
        ('${CLUB_NEW}', 'mallory-club', 'Mallory Club', '${MALLORY}', 'open') RETURNING id::text;`,
    );
    expect(id).toBe(CLUB_NEW);
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_NEW}' AND user_id='${MALLORY}' AND role='owner';`)).toBe("1");
    expect(query(`SELECT member_count::text FROM public.clubs WHERE id='${CLUB_NEW}';`)).toBe("1");
  });

  it("DUPLICATE: second identical self-insert stays a unique violation, never a second row", () => {
    expect(tryJoin(CLUB_OPEN2, DUP, "member")).toBe("ALLOWED");
    expect(tryJoin(CLUB_OPEN2, DUP, "member")).toBe("DUPLICATE:23505");
    expect(query(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_OPEN2}' AND user_id='${DUP}';`)).toBe("1");
  });

  it("HELPER PARITY: club_allows_direct_join agrees with the server gate cell-by-cell", () => {
    const flag = (club: string) => query(`SELECT public.club_allows_direct_join('${club}')::text;`);
    expect(flag(CLUB_OPEN)).toBe("true");
    expect(flag(CLUB_REQUEST)).toBe("false");
    expect(flag(CLUB_CLOSED)).toBe("false");
    expect(flag(CLUB_NOREC)).toBe("false");
    expect(flag("99999999-9999-9999-9999-999999999999")).toBe("false");
  });
});
