/**
 * PGlite-backed mirror of club-members-rls-postgres.test.ts.
 *
 * Applies the ACTUAL committed migration bodies (the real join-requests file
 * with its guard trigger + approve RPC, and the real hardening migration)
 * against a real Postgres engine and asserts the same admission matrix.
 *
 * Evidence class: LOCAL_RUNTIME — same SQL, real engine. PGlite is not
 * Supabase (fresh instance: no auth schema, no roles), so the harness builds
 * those seams explicitly (roles + auth.uid() + USAGE grants, exactly as
 * production exposes them). The canonical DISPOSABLE_POSTGRES (docker) suite
 * next to this file re-proves everything without stubs where docker runs.
 *
 * Each `it` maps 1:1 to the docker suite. A regression breaks the suite
 * instead of hiding in a log.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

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

let db: PGlite;

async function q(sql: string): Promise<any[]> {
  return (await db.query(sql)).rows as any[];
}

async function scalar(sql: string): Promise<string> {
  const rows = await q(sql);
  const r = rows[0] as any;
  if (r === undefined || r === null) return "";
  if (Array.isArray(r)) return String(r[0] ?? "");
  const v = Object.values(r)[0];
  return String(v ?? "");
}

/** Run SQL as an ordinary authenticated user (RLS enforced, auth.uid set). */
async function asUser(
  user: string,
  sql: string,
): Promise<{ ok: boolean; out?: string; err?: string }> {
  await db.exec(`SELECT set_config('ilwir.test_uid', '${user}', false);`);
  await db.exec(`SET ROLE authenticated;`);
  try {
    const out = await scalar(sql);
    return { ok: true, out };
  } catch (e) {
    return { ok: false, err: e instanceof Error ? e.message : "non-error" };
  } finally {
    await db.exec(`RESET ROLE;`);
  }
}

async function tryJoin(club: string, user: string, role: string): Promise<string> {
  const r = await asUser(
    user,
    `SELECT public.try_member_insert('${club}', '${user}', '${role}'::public.club_role) AS r;`,
  );
  if (r.ok) return r.out ?? "";
  return `THREW:${r.err ?? ""}`;
}

async function expectDenied(p: Promise<string>): Promise<void> {
  const out = await p;
  expect(out).toMatch(/DENIED:42501|row-level security/);
}

beforeAll(async () => {
  db = new PGlite();
  const X = (s: string) => db.exec(s);
  await X(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;`);
  await X(`CREATE SCHEMA auth;`);
  await X(`CREATE TABLE auth.users (id uuid PRIMARY KEY);`);
  await X(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('ilwir.test_uid', true), '')::uuid $$;`);
  await X(`GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;`);
  await X(`GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;`);
  await X(`CREATE TYPE public.club_role AS ENUM ('owner','admin','member');`);
  await X(`CREATE TYPE public.app_role AS ENUM
    ('admin','moderator','user','super_admin','store_manager','tournament_manager');`);
  await X(`CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, PRIMARY KEY (user_id, role));`);
  await X(`CREATE TABLE public.clubs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL, name text NOT NULL,
    owner_id uuid NOT NULL,
    is_public boolean NOT NULL DEFAULT true,
    is_recruiting boolean NOT NULL DEFAULT true,
    join_policy text NOT NULL DEFAULT 'open',
    member_count integer NOT NULL DEFAULT 0,
    CONSTRAINT clubs_join_policy_check CHECK (join_policy IN ('open','request','closed')));`);
  await X(`CREATE TABLE public.club_members (
    id uuid primary key default gen_random_uuid(),
    club_id uuid not null references public.clubs(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    role public.club_role not null default 'member',
    joined_at timestamptz not null default now(),
    unique (club_id, user_id));`);
  await X(`ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;`);
  await X(`ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;`);
  await X(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.clubs TO authenticated;`);
  await X(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.club_members TO authenticated;`);
  await X(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;`);
  await X(`CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;`);
  await X(`CREATE OR REPLACE FUNCTION public.is_club_admin(_club_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.clubs c WHERE c.id = _club_id AND c.owner_id = _user_id)
    OR EXISTS (SELECT 1 FROM public.club_members cm WHERE cm.club_id = _club_id
      AND cm.user_id = _user_id AND cm.role IN ('owner','admin')); $$;`);
  await X(`CREATE OR REPLACE FUNCTION public.is_club_member(_club_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.club_members WHERE club_id = _club_id AND user_id = _user_id) $$;`);
  await X(`CREATE OR REPLACE FUNCTION public.club_members_count_sync()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    BEGIN
      IF (TG_OP = 'INSERT') THEN
        UPDATE public.clubs SET member_count = member_count + 1 WHERE id = NEW.club_id;
      ELSIF (TG_OP = 'DELETE') THEN
        UPDATE public.clubs SET member_count = GREATEST(member_count - 1, 0) WHERE id = OLD.club_id;
      END IF;
      RETURN NULL;
    END $fn$;`);
  await X(`CREATE TRIGGER trg_club_members_count AFTER INSERT OR DELETE ON public.club_members
    FOR EACH ROW EXECUTE FUNCTION public.club_members_count_sync();`);
  await X(`CREATE OR REPLACE FUNCTION public.clubs_after_insert()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
    BEGIN
      INSERT INTO public.club_members(club_id, user_id, role)
      VALUES (NEW.id, NEW.owner_id, 'owner') ON CONFLICT DO NOTHING;
      RETURN NEW;
    END $fn$;`);
  await X(`CREATE TRIGGER trg_clubs_after_insert AFTER INSERT ON public.clubs
    FOR EACH ROW EXECUTE FUNCTION public.clubs_after_insert();`);

  // REAL files, verbatim from disk — the join-requests path and the fix.
  await X(readFileSync("supabase/migrations/20260831090000_club_join_requests.sql", "utf8"));
  await X(readFileSync("supabase/migrations/20260924120000_club_members_direct_join_policy_hardening.sql", "utf8"));

  await X(`CREATE POLICY "clubs read" ON public.clubs FOR SELECT TO authenticated
    USING (is_public = true OR owner_id = auth.uid() OR public.is_club_member(id, auth.uid())
      OR public.has_role(auth.uid(), 'admin'::public.app_role));`);
  await X(`CREATE POLICY "clubs insert own" ON public.clubs FOR INSERT TO authenticated
    WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));`);
  await X(`CREATE OR REPLACE FUNCTION public.try_member_insert(_club uuid, _user uuid, _role public.club_role)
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
  await X(`GRANT EXECUTE ON FUNCTION public.try_member_insert(uuid, uuid, public.club_role) TO authenticated;`);

  await X(`INSERT INTO auth.users (id) VALUES
    ('${OWNER}'),('${ALICE}'),('${BOB}'),('${MALLORY}'),('${PLATADMIN}'),('${DUP}');`);
  await X(`INSERT INTO public.user_roles (user_id, role) VALUES ('${PLATADMIN}', 'admin');`);
  await X(`INSERT INTO public.clubs (id, slug, name, owner_id, join_policy) VALUES
    ('${CLUB_OPEN}', 'open-club', 'Open Club', '${OWNER}', 'open'),
    ('${CLUB_OPEN2}', 'open-club-2', 'Open Club 2', '${OWNER}', 'open'),
    ('${CLUB_REQUEST}', 'request-club', 'Request Club', '${OWNER}', 'request'),
    ('${CLUB_CLOSED}', 'closed-club', 'Closed Club', '${OWNER}', 'closed'),
    ('${CLUB_NOREC}', 'quiet-club', 'Quiet Club', '${OWNER}', 'open');`);
  await X(`UPDATE public.clubs SET is_recruiting = false WHERE id = '${CLUB_NOREC}';`);
}, 180_000);

describe("PR14 RLS closure — club_members direct INSERT (PGlite mirror)", () => {
  it("CONTROL: auth.uid() resolves as the caller", async () => {
    expect((await asUser(ALICE, `SELECT auth.uid()::text AS u;`)).out).toBe(ALICE);
    expect((await asUser(MALLORY, `SELECT auth.uid()::text AS u;`)).out).toBe(MALLORY);
  });

  it("wires exactly one hardened INSERT policy delegating to the canonical helper", async () => {
    expect(await scalar(`SELECT count(*) FROM pg_policies
      WHERE schemaname='public' AND tablename='club_members' AND cmd='INSERT';`)).toBe("1");
    const check = await scalar(`SELECT with_check FROM pg_policies
      WHERE schemaname='public' AND tablename='club_members' AND policyname='club_members self join';`);
    expect(check).toContain("club_allows_direct_join");
    const helper = await scalar(`SELECT prosrc FROM pg_proc WHERE proname='club_allows_direct_join';`);
    expect(helper).toContain("join_policy");
    expect(helper).toContain("is_recruiting");
  });

  it("OPEN club: ordinary user direct-inserts own member row", async () => {
    expect(await tryJoin(CLUB_OPEN, ALICE, "member")).toBe("ALLOWED");
    expect(await scalar(`SELECT role::text FROM public.club_members
      WHERE club_id='${CLUB_OPEN}' AND user_id='${ALICE}';`)).toBe("member");
  });

  it("REQUEST club: ordinary direct self-join is denied", async () => {
    await expectDenied(tryJoin(CLUB_REQUEST, BOB, "member"));
    expect(await scalar(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_REQUEST}' AND user_id='${BOB}';`)).toBe("0");
  });

  it("CLOSED club: ordinary direct self-join is denied", async () => {
    await expectDenied(tryJoin(CLUB_CLOSED, ALICE, "member"));
    expect(await scalar(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_CLOSED}' AND user_id='${ALICE}';`)).toBe("0");
  });

  it("NOT RECRUITING open-policy club: ordinary direct self-join is denied", async () => {
    expect(await scalar(`SELECT join_policy || ':' || is_recruiting::text FROM public.clubs WHERE id='${CLUB_NOREC}';`)).toBe(
      "open:false",
    );
    await expectDenied(tryJoin(CLUB_NOREC, BOB, "member"));
  });

  it("SELF-ESCALATION: admin/owner self-rows are denied", async () => {
    await expectDenied(tryJoin(CLUB_OPEN, MALLORY, "admin"));
    await expectDenied(tryJoin(CLUB_OPEN, MALLORY, "owner"));
    expect(await scalar(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_OPEN}' AND user_id='${MALLORY}';`)).toBe("0");
  });

  it("OTHER USER: inserting another person's row is denied", async () => {
    await expectDenied(
      asUser(MALLORY, `SELECT public.try_member_insert('${CLUB_OPEN}', '${BOB}', 'member'::public.club_role) AS r;`).then(
        (r) => r.ok ? (r.out ?? "") : `THREW:${r.err ?? ""}`,
      ),
    );
  });

  it("STAFF PATHS PRESERVED: owner and platform admin can still place members", async () => {
    expect(
      await tryJoinAs(OWNER, CLUB_REQUEST, ALICE),
    ).toBe("ALLOWED");
    expect(
      await tryJoinAs(PLATADMIN, CLUB_CLOSED, BOB),
    ).toBe("ALLOWED");
  });

  it("REQUEST APPROVAL: owner approve RPC creates membership atomically; stranger refused", async () => {
    const ask = await asUser(
      BOB,
      `INSERT INTO public.club_join_requests (club_id, user_id) VALUES ('${CLUB_REQUEST}', '${BOB}') RETURNING status AS s;`,
    );
    expect(ask.ok).toBe(true);
    expect(ask.out).toBe("pending");
    const req = await scalar(`SELECT id::text FROM public.club_join_requests
      WHERE club_id='${CLUB_REQUEST}' AND user_id='${BOB}';`);
    const stranger = await asUser(MALLORY, `SELECT public.approve_club_join_request('${req}');`);
    expect(stranger.ok).toBe(false);
    expect(stranger.err).toMatch(/Only the club owner/);
    const owner = await asUser(OWNER, `SELECT public.approve_club_join_request('${req}');`);
    expect(owner.ok).toBe(true);
    expect(await scalar(`SELECT role::text FROM public.club_members
      WHERE club_id='${CLUB_REQUEST}' AND user_id='${BOB}';`)).toBe("member");
    expect(await scalar(`SELECT status FROM public.club_join_requests WHERE id='${req}';`)).toBe("approved");
  });

  it("CLUB CREATION: creator becomes owner exactly once via trigger", async () => {
    const made = await asUser(
      MALLORY,
      `INSERT INTO public.clubs (id, slug, name, owner_id, join_policy) VALUES
        ('${CLUB_NEW}', 'mallory-club', 'Mallory Club', '${MALLORY}', 'open') RETURNING id::text AS i;`,
    );
    expect(made.ok).toBe(true);
    expect(made.out).toBe(CLUB_NEW);
    expect(await scalar(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_NEW}' AND user_id='${MALLORY}' AND role='owner';`)).toBe("1");
    expect(await scalar(`SELECT member_count::text FROM public.clubs WHERE id='${CLUB_NEW}';`)).toBe("1");
  });

  it("DUPLICATE: second identical self-insert stays a unique violation", async () => {
    expect(await tryJoin(CLUB_OPEN2, DUP, "member")).toBe("ALLOWED");
    expect(await tryJoin(CLUB_OPEN2, DUP, "member")).toBe("DUPLICATE:23505");
    expect(await scalar(`SELECT count(*) FROM public.club_members
      WHERE club_id='${CLUB_OPEN2}' AND user_id='${DUP}';`)).toBe("1");
  });

  it("HELPER PARITY: club_allows_direct_join agrees with the server gate cell-by-cell", async () => {
    const flag = (club: string) => scalar(`SELECT public.club_allows_direct_join('${club}')::text AS f;`);
    expect(await flag(CLUB_OPEN)).toBe("true");
    expect(await flag(CLUB_REQUEST)).toBe("false");
    expect(await flag(CLUB_CLOSED)).toBe("false");
    expect(await flag(CLUB_NOREC)).toBe("false");
    expect(await flag("99999999-9999-9999-9999-999999999999")).toBe("false");
  });
});

async function tryJoinAs(staff: string, club: string, user: string): Promise<string> {
  const r = await asUser(
    staff,
    `SELECT public.try_member_insert('${club}', '${user}', 'member'::public.club_role) AS r;`,
  );
  return r.ok ? (r.out ?? "") : `THREW:${r.err ?? ""}`;
}
