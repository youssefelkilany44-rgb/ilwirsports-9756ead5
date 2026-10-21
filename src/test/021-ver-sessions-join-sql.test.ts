// @vitest-environment node
// 021 T060 / FR-047 (SES-FR-05, SES-FR-06; PIP 03:S2.1) — characterization of the canonical join_session RPC.
// The RPC body is the shipped migration 20260915100000 (the latest definition of public.join_session), executed
// unmodified on PGlite. The tables and enums it reads are minimal stubs with the real column names and types.
// The two helpers it calls (has_session_invite, is_club_member) are extracted byte-for-byte from their shipped
// migrations. PGlite is single-connection, so the row-lock race is NOT proven here (see the it.todo at the end).
// Defects are recorded as it.fails with the intended assertion. They are logged in evidence/lane-ver.md.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8");
function shippedFunction(file: string, name: string): string {
  const src = migration(file);
  const match = src.match(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`, "i"));
  if (!match) throw new Error(`${name} not found in ${file}`);
  return match[0];
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const P2 = id(3);
const P3 = id(4);
const INV = id(5);
const NOPHONE = id(6);
const OPEN = id(101);
const LOCKED = id(102);
const CANCELLED = id(103);
const COMPLETED = id(104);
const EXPIRED = id(105);
const PRIVATE = id(106);
const REQ = id(107);
const FEMALE = id(108);
const CLUB = id(109);
const ATTENDED = id(110);
const CLUB_ID = id(201);

let db: PGlite;

// Runs a statement as the signed-in role with auth.uid() set the way Supabase sets request.jwt.claim.sub.
async function as(uid: string | null, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}
const joinAs = async (uid: string | null, sessionId: string) =>
  (await as(uid, `SELECT public.join_session('${sessionId}'::uuid) AS status;`))[0].status;

async function participants(sessionId: string): Promise<Array<{ user_id: string; status: string }>> {
  return (await db.query<{ user_id: string; status: string }>(
    `SELECT user_id, status::text AS status FROM public.session_participants WHERE session_id = '${sessionId}' ORDER BY user_id;`,
  )).rows;
}
async function statusOf(sessionId: string, userId: string): Promise<string | undefined> {
  return (await participants(sessionId)).find((r) => r.user_id === userId)?.status;
}

async function seed(): Promise<void> {
  await db.exec(`
    TRUNCATE public.session_participants, public.session_invites, public.session_access_requests,
      public.club_members, public.profiles, public.sessions CASCADE;
    INSERT INTO public.profiles (id, gender, phone) VALUES
      ('${HOST}', 'male', '+60100'), ('${P1}', 'male', '+60111'), ('${P2}', 'female', '+60222'),
      ('${P3}', NULL, '+60333'), ('${INV}', 'male', '+60444'), ('${NOPHONE}', 'male', NULL);
    INSERT INTO public.sessions (id, host_id, title, visibility, access, club_id, capacity, gender, joins_locked, status, end_at) VALUES
      ('${OPEN}', '${HOST}', 'Open', 'public', 'open', NULL, 2, 'any', false, 'scheduled', now() + interval '1 day'),
      ('${LOCKED}', '${HOST}', 'Locked', 'public', 'open', NULL, 14, 'any', true, 'scheduled', now() + interval '1 day'),
      ('${CANCELLED}', '${HOST}', 'Cancelled', 'public', 'open', NULL, 14, 'any', false, 'cancelled', now() + interval '1 day'),
      ('${COMPLETED}', '${HOST}', 'Completed', 'public', 'open', NULL, 14, 'any', false, 'completed', now() - interval '1 day'),
      ('${EXPIRED}', '${HOST}', 'Expired', 'public', 'open', NULL, 14, 'any', false, 'scheduled', now() - interval '1 hour'),
      ('${PRIVATE}', '${HOST}', 'Private', 'private', 'open', NULL, 14, 'any', false, 'scheduled', now() + interval '1 day'),
      ('${REQ}', '${HOST}', 'Request', 'public', 'private', NULL, 14, 'any', false, 'scheduled', now() + interval '1 day'),
      ('${FEMALE}', '${HOST}', 'Female only', 'public', 'open', NULL, 14, 'female', false, 'scheduled', now() + interval '1 day'),
      ('${CLUB}', '${HOST}', 'Club', 'club', 'open', '${CLUB_ID}', 14, 'any', false, 'scheduled', now() + interval '1 day'),
      ('${ATTENDED}', '${HOST}', 'Attended seat', 'public', 'open', NULL, 2, 'any', false, 'scheduled', now() + interval '1 day');
    -- The host row that create_session_with_host_participant writes when include_host is true.
    INSERT INTO public.session_participants (session_id, user_id, status) VALUES
      ('${OPEN}', '${HOST}', 'joined'), ('${ATTENDED}', '${HOST}', 'joined'), ('${ATTENDED}', '${P2}', 'attended');
    INSERT INTO public.club_members (club_id, user_id, role) VALUES ('${CLUB_ID}', '${P1}', 'member');
    INSERT INTO public.session_invites (session_id, created_by, invited_user_id, expires_at, revoked_at) VALUES
      ('${PRIVATE}', '${HOST}', '${INV}', NULL, NULL),
      ('${PRIVATE}', '${HOST}', '${P2}', now() - interval '1 minute', NULL),
      ('${PRIVATE}', '${HOST}', '${P3}', NULL, now() - interval '1 minute');
    INSERT INTO public.session_access_requests (session_id, user_id, status) VALUES
      ('${REQ}', '${P1}', 'pending'), ('${REQ}', '${P2}', 'approved'), ('${REQ}', '${P3}', 'rejected');
  `);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club', 'unlisted');
    CREATE TYPE public.participant_status AS ENUM ('joined', 'waitlist', 'left', 'kicked', 'attended');
    CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, title text NOT NULL,
      visibility public.session_visibility NOT NULL DEFAULT 'public', access text NOT NULL DEFAULT 'open',
      club_id uuid, capacity integer NOT NULL DEFAULT 10, gender text, joins_locked boolean NOT NULL DEFAULT false,
      status public.session_status NOT NULL DEFAULT 'scheduled', end_at timestamptz
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(), UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.session_invites (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, created_by uuid NOT NULL,
      invited_user_id uuid, token text UNIQUE, expires_at timestamptz, revoked_at timestamptz,
      used_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.session_access_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, user_id uuid NOT NULL,
      status text NOT NULL DEFAULT 'pending'
    );
    CREATE TABLE public.club_members (club_id uuid NOT NULL, user_id uuid NOT NULL, role text NOT NULL DEFAULT 'member');
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, gender text, phone text);
  `);
  // Real helper bodies, byte-identical to the shipped migrations.
  await db.exec(shippedFunction("20260511220249_0952c544-855a-4736-88d3-b70f0931ee02.sql", "has_session_invite"));
  await db.exec(shippedFunction("20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql", "is_club_member"));
  // The canonical RPC under test: the shipped latest definition of public.join_session.
  await db.exec(migration("20260915100000_join_session_current_gender_and_kicked_guard.sql"));
}, 60_000);
beforeEach(async () => { await seed(); });
afterAll(async () => { await db?.close(); });

describe("VER sessions T060 — canonical join_session authority", () => {
  it("an unauthenticated call is refused before any row is read or written", async () => {
    await expect(as(null, `SELECT public.join_session('${OPEN}'::uuid);`)).rejects.toThrow(/Not authenticated/);
    expect(await statusOf(OPEN, P1)).toBeUndefined();
  });

  it("anon holds no EXECUTE on join_session and authenticated does, so there is no direct path", async () => {
    const rows = (await db.query<{ anon_can: boolean; auth_can: boolean }>(
      "SELECT has_function_privilege('anon', 'public.join_session(uuid)', 'EXECUTE') AS anon_can, " +
        "has_function_privilege('authenticated', 'public.join_session(uuid)', 'EXECUTE') AS auth_can;",
    )).rows[0];
    expect(rows).toEqual({ anon_can: false, auth_can: true });
  });

  it("a locked session refuses an ordinary player but never locks out the host", async () => {
    await expect(joinAs(P1, LOCKED)).rejects.toThrow(/Joins are locked/);
    expect(await statusOf(LOCKED, P1)).toBeUndefined();
    expect(await joinAs(HOST, LOCKED)).toBe("joined");
  });

  it("a kicked player is refused, and a retry never reactivates the row", async () => {
    await db.exec(`INSERT INTO public.session_participants (session_id, user_id, status) VALUES ('${OPEN}', '${P2}', 'kicked');`);
    await expect(joinAs(P2, OPEN)).rejects.toThrow(/removed from this session/);
    await expect(joinAs(P2, OPEN)).rejects.toThrow(/removed from this session/);
    expect(await statusOf(OPEN, P2)).toBe("kicked");
  });

  it("an active player's retry is an idempotent replay that writes no second row", async () => {
    await db.exec(`INSERT INTO public.session_participants (session_id, user_id, status) VALUES ('${LOCKED}', '${P3}', 'joined');`);
    expect(await joinAs(P3, LOCKED)).toBe("joined");
    expect((await participants(LOCKED)).filter((r) => r.user_id === P3)).toHaveLength(1);
  });

  it("a private session admits only the host and a live invite holder, never an expired or revoked invite", async () => {
    await expect(joinAs(P1, PRIVATE)).rejects.toThrow(/private session/);
    await expect(joinAs(P2, PRIVATE)).rejects.toThrow(/private session/);
    await expect(joinAs(P3, PRIVATE)).rejects.toThrow(/private session/);
    expect(await joinAs(INV, PRIVATE)).toBe("joined");
  });

  it("a private-access session admits only an approved request, never a pending or rejected one", async () => {
    await expect(joinAs(P1, REQ)).rejects.toThrow(/Host approval required/);
    await expect(joinAs(P3, REQ)).rejects.toThrow(/Host approval required/);
    expect(await joinAs(P2, REQ)).toBe("joined");
  });

  it("a club session admits a member of that club and refuses a non-member", async () => {
    expect(await joinAs(P1, CLUB)).toBe("joined");
    await expect(joinAs(P2, CLUB)).rejects.toThrow(/private session/);
  });

  it("a new player with no phone number on file is asked to add one before the first join", async () => {
    await expect(joinAs(NOPHONE, OPEN)).rejects.toThrow(/Add your number/);
    expect(await statusOf(OPEN, NOPHONE)).toBeUndefined();
  });

  it("a gender-restricted session refuses a mismatched category and an unset one", async () => {
    await expect(joinAs(P1, FEMALE)).rejects.toThrow(/player restriction/);
    await expect(joinAs(P3, FEMALE)).rejects.toThrow(/Set your category/);
    expect(await joinAs(P2, FEMALE)).toBe("joined");
  });

  it("host math: the host's own place counts once, so with one place left the next joiner waits and a retry stays waitlisted", async () => {
    expect(await joinAs(P1, OPEN)).toBe("joined");
    expect(await joinAs(P2, OPEN)).toBe("waitlist");
    expect(await joinAs(P2, OPEN)).toBe("waitlist");
    const rows = await participants(OPEN);
    expect(rows.filter((r) => r.status === "joined")).toHaveLength(2);
    expect(rows.filter((r) => r.status === "waitlist")).toHaveLength(1);
  });

  it("an attended player still occupies a seat: joined plus attended count against capacity", async () => {
    expect(await joinAs(P1, ATTENDED)).toBe("waitlist");
  });

  // DEFECT (PIP 03:S2.1; SES-FR-05 "locked/ended session ... canonical RPC refuses"). Observed: join_session has no
  // status or end_at check, so it admits a joined row into a cancelled session. The MCP tool and the UI pre-check
  // status, so the refusal holds only on those paths. Recorded in evidence/lane-ver.md; not fixed in 021.
  it.fails("DEFECT SES-FR-05 ended: the canonical RPC refuses a join to a cancelled session", async () => {
    await expect(joinAs(P1, CANCELLED)).rejects.toThrow(/closed|ended|cancel/i);
  });

  // DEFECT (SES-FR-05 "ended"). Same root cause: a completed session is still joinable through the RPC.
  it.fails("DEFECT SES-FR-05 ended: the canonical RPC refuses a join to a completed session", async () => {
    await expect(joinAs(P1, COMPLETED)).rejects.toThrow(/closed|ended|complete/i);
  });

  // DEFECT (SES-FR-05 "ended"; the stated intent in migration 20260930103000 lines 96-99 is to never promote or admit
  // into an expired session). Same root cause: join_session never reads end_at.
  it.fails("DEFECT SES-FR-05 ended: the canonical RPC refuses a join after the session end time", async () => {
    await expect(joinAs(P1, EXPIRED)).rejects.toThrow(/closed|ended|expired/i);
  });

  // BLOCKED (PIP 03:S2.2 "runtime races need disposable DB proof"): two contenders for the last seat must serialize on
  // the session row lock (FOR UPDATE). PGlite is one connection, so no second transaction can run during the first.
  it.todo("BLOCKED: two concurrent joins for the last seat serialize on the FOR UPDATE row lock (needs disposable multi-connection Postgres)");
});
