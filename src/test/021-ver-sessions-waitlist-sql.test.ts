// @vitest-environment node
// 021 T060 / FR-047 (SES-FR-05 direct-insert denial, SES-FR-06 capacity/waitlist and host math; PIP 03:S2.2).
// Shipped bodies, run unmodified on PGlite: create_session_with_host_participant (20260704045941), join_session
// (20260915100000), promote_next_waitlist_player (20260930103000, the latest definition, which also revokes direct
// participant INSERT and the private QR columns), and the automatic promote_waitlist trigger (20260703171630 body,
// trigger DDL from 20260510144357). PGlite is single-connection: the concurrent race is recorded as it.todo.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8");
function extract(file: string, pattern: RegExp, label: string): string {
  const match = migration(file).match(pattern);
  if (!match) throw new Error(`${label} not found in ${file}`);
  return match[0];
}
const F_CREATE = "20260704045941_f8d77908-3216-47ee-9217-3ecd8d4fae27.sql";
const F_JOIN = "20260915100000_join_session_current_gender_and_kicked_guard.sql";
const F_PROMOTE_RPC = "20260930103000_session_core_privacy_waitlist.sql";
const F_PROMOTE_FN = "20260703171630_fbc0ae47-5223-4b57-ba4a-d8c3dfae94f1.sql";
const F_PROMOTE_TRIGGER = "20260510144357_361b5a44-37c2-42f3-b4ad-7d60bd966e32.sql";
const F_HAS_INVITE = "20260511220249_0952c544-855a-4736-88d3-b70f0931ee02.sql";
const F_IS_CLUB_MEMBER = "20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const P1 = id(2);
const P2 = id(3);
const P3 = id(4);
const CANCELLED = id(101);
const EXPIRED = id(102);
const COMPLETED = id(103);
const LIVE_FULL = id(104);

let db: PGlite;

async function as(uid: string | null, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}
const joinAs = async (uid: string, sessionId: string) =>
  (await as(uid, `SELECT public.join_session('${sessionId}'::uuid) AS status;`))[0].status as string;
const promoteAs = async (uid: string, sessionId: string) =>
  (await as(uid, `SELECT public.promote_next_waitlist_player('${sessionId}'::uuid) AS promoted;`))[0].promoted as string | null;
async function createSession(uid: string, includeHost: boolean, capacity: number): Promise<string> {
  const rows = await as(
    uid,
    `SELECT (public.create_session_with_host_participant(_title => 'Night game', _capacity => ${capacity}, _include_host => ${includeHost},
       _start_at => now() + interval '1 day', _end_at => now() + interval '2 days')).id AS id;`,
  );
  return rows[0].id as string;
}
async function rowsOf(sessionId: string): Promise<Array<{ user_id: string; status: string }>> {
  return (await db.query<{ user_id: string; status: string }>(
    `SELECT user_id, status::text AS status FROM public.session_participants WHERE session_id = '${sessionId}' ORDER BY joined_at, user_id;`,
  )).rows;
}
const statusOf = async (sessionId: string, userId: string) =>
  (await rowsOf(sessionId)).find((r) => r.user_id === userId)?.status;

async function seed(): Promise<void> {
  await db.exec(`
    TRUNCATE public.session_participants, public.session_invites, public.club_members, public.profiles, public.sessions CASCADE;
    INSERT INTO public.profiles (id, gender, phone) VALUES
      ('${HOST}', 'male', '+60100'), ('${P1}', 'male', '+60111'), ('${P2}', 'male', '+60222'), ('${P3}', 'male', '+60333');
    INSERT INTO public.sessions (id, host_id, title, visibility, access, capacity, status, end_at, payment_qr_url) VALUES
      ('${CANCELLED}', '${HOST}', 'Cancelled', 'public', 'open', 2, 'cancelled', now() + interval '1 day', NULL),
      ('${EXPIRED}', '${HOST}', 'Expired', 'public', 'open', 2, 'scheduled', now() - interval '1 hour', NULL),
      ('${COMPLETED}', '${HOST}', 'Completed', 'public', 'open', 2, 'completed', now() + interval '1 day', NULL),
      ('${LIVE_FULL}', '${HOST}', 'Live', 'public', 'open', 2, 'live', now() + interval '1 day', NULL);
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
    CREATE TYPE public.skill_level AS ENUM ('beginner', 'intermediate', 'advanced');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), host_id uuid NOT NULL, title text NOT NULL, description text,
      sport_id uuid, club_id uuid, start_at timestamptz, end_at timestamptz, venue_name text, venue_address text,
      venue_type text DEFAULT 'outdoor', lat double precision, lng double precision,
      capacity integer NOT NULL DEFAULT 10, fee_cents integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'MYR',
      visibility public.session_visibility NOT NULL DEFAULT 'public', access text NOT NULL DEFAULT 'open',
      min_skill public.skill_level, recurrence_rule text, game_template text, min_games_per_team integer,
      include_host boolean NOT NULL DEFAULT true, gender text, joins_locked boolean NOT NULL DEFAULT false,
      play_format text, photographer boolean NOT NULL DEFAULT false, payment_qr_url text,
      payment_qr_verified boolean NOT NULL DEFAULT false, sport_settings jsonb NOT NULL DEFAULT '{}'::jsonb,
      qr_token text, status public.session_status NOT NULL DEFAULT 'scheduled'
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(), attended_at timestamptz, UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.session_invites (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, created_by uuid NOT NULL,
      invited_user_id uuid, token text UNIQUE, expires_at timestamptz, revoked_at timestamptz,
      used_count integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.session_access_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending');
    CREATE TABLE public.club_members (club_id uuid NOT NULL, user_id uuid NOT NULL, role text NOT NULL DEFAULT 'member');
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, gender text, phone text);
    -- Column-level grants reproduce the prior state the 20260930 migration narrows (payment_qr_url was still readable).
    GRANT SELECT (id, title, status, visibility, capacity, end_at, payment_qr_url) ON public.sessions TO anon, authenticated;
  `);
  await db.exec(shippedHelper(F_HAS_INVITE, "has_session_invite"));
  await db.exec(shippedHelper(F_IS_CLUB_MEMBER, "is_club_member"));
  // Canonical creation RPC (host seated once when include_host is true). Its own lockdown DO-blocks run unmodified.
  await db.exec(migration(F_CREATE));
  // Canonical join RPC.
  await db.exec(migration(F_JOIN));
  // Automatic promotion trigger: the latest promote_waitlist() body, wired by the shipped trigger DDL.
  await db.exec(extract(F_PROMOTE_FN, /CREATE OR REPLACE FUNCTION public\.promote_waitlist\(\)[\s\S]*?END \$\$;/, "promote_waitlist"));
  await db.exec(extract(F_PROMOTE_TRIGGER, /DROP TRIGGER IF EXISTS session_participants_promote ON public\.session_participants;[\s\S]*?FOR EACH ROW EXECUTE FUNCTION public\.promote_waitlist\(\);/, "promote trigger DDL"));
  // The 20260930 migration preflight requires the RPC to exist; a placeholder with the same signature is replaced by the shipped body.
  await db.exec("CREATE FUNCTION public.promote_next_waitlist_player(p_session_id uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;");
  await db.exec(migration(F_PROMOTE_RPC));
  await seed();
}, 60_000);
beforeEach(async () => { await seed(); });
afterAll(async () => { await db?.close(); });

function shippedHelper(file: string, name: string): string {
  return extract(file, new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`, "i"), name);
}

describe("VER sessions T060 — host math and the canonical create RPC", () => {
  it("the create RPC seats the host exactly once when include_host is true and not at all when it is false", async () => {
    const seated = await createSession(HOST, true, 2);
    const unseated = await createSession(HOST, false, 2);
    expect((await rowsOf(seated)).filter((r) => r.user_id === HOST)).toEqual([{ user_id: HOST, status: "joined" }]);
    expect((await rowsOf(unseated)).filter((r) => r.user_id === HOST)).toHaveLength(0);
  });

  it("with the host seated, one place is left: the first joiner is seated and the second is waitlisted", async () => {
    const sid = await createSession(HOST, true, 2);
    expect(await joinAs(P1, sid)).toBe("joined");
    expect(await joinAs(P2, sid)).toBe("waitlist");
  });

  it("with the host not seated, both places go to players and the third joiner waits", async () => {
    const sid = await createSession(HOST, false, 2);
    expect(await joinAs(P1, sid)).toBe("joined");
    expect(await joinAs(P2, sid)).toBe("joined");
    expect(await joinAs(P3, sid)).toBe("waitlist");
  });
});

describe("VER sessions T060 — waitlist promotion (atomic, capacity-true)", () => {
  it("when a seated player leaves, the trigger promotes exactly the oldest waitlisted player into the freed seat", async () => {
    const sid = await createSession(HOST, true, 2);
    await joinAs(P1, sid); // seated, so the host and P1 fill capacity
    await joinAs(P2, sid); // waitlist
    await joinAs(P3, sid); // waitlist
    await db.exec(`UPDATE public.session_participants SET joined_at = '2026-10-18T10:00:00Z' WHERE session_id = '${sid}' AND user_id = '${P2}';`);
    await db.exec(`UPDATE public.session_participants SET joined_at = '2026-10-18T10:05:00Z' WHERE session_id = '${sid}' AND user_id = '${P3}';`);
    await db.exec(`UPDATE public.session_participants SET status = 'left' WHERE session_id = '${sid}' AND user_id = '${P1}';`);
    expect(await statusOf(sid, P2)).toBe("joined");
    expect(await statusOf(sid, P3)).toBe("waitlist");
  });

  it("a waitlisted player leaving frees no seat, so the next waitlisted player is not promoted", async () => {
    const sid = await createSession(HOST, true, 2);
    await joinAs(P1, sid); // seated; the host and P1 fill capacity
    await joinAs(P2, sid); // waitlist
    await joinAs(P3, sid); // waitlist
    await db.exec(`UPDATE public.session_participants SET status = 'left' WHERE session_id = '${sid}' AND user_id = '${P2}';`);
    expect(await statusOf(sid, P3)).toBe("waitlist");
    expect((await rowsOf(sid)).filter((r) => r.status === "joined").map((r) => r.user_id).sort()).toEqual([HOST, P1].sort());
  });

  it("an attended player occupies a seat: promotion does not overfill a session whose seats are joined plus attended", async () => {
    await db.exec(`INSERT INTO public.session_participants (session_id, user_id, status) VALUES
      ('${LIVE_FULL}', '${HOST}', 'joined'), ('${LIVE_FULL}', '${P1}', 'attended'), ('${LIVE_FULL}', '${P2}', 'waitlist');`);
    expect(await promoteAs(HOST, LIVE_FULL)).toBeNull();
    expect(await statusOf(LIVE_FULL, P2)).toBe("waitlist");
  });

  it("the promotion RPC seats the oldest waitlisted player into a newly freed place and returns that player, then refuses a full session", async () => {
    const sid = await createSession(HOST, true, 2);
    await joinAs(P1, sid);
    await joinAs(P2, sid);
    await db.exec(`UPDATE public.sessions SET capacity = 3 WHERE id = '${sid}';`); // frees one place without a participant write
    expect(await promoteAs(HOST, sid)).toBe(P2);
    expect(await statusOf(sid, P2)).toBe("joined");
    expect(await promoteAs(HOST, sid)).toBeNull();
  });

  it("promotion never seats anyone into a cancelled, completed or expired session", async () => {
    for (const sid of [CANCELLED, COMPLETED, EXPIRED]) {
      await db.exec(`INSERT INTO public.session_participants (session_id, user_id, status) VALUES ('${sid}', '${P3}', 'waitlist');`);
      expect(await promoteAs(HOST, sid), sid).toBeNull();
      expect(await statusOf(sid, P3), sid).toBe("waitlist");
    }
  });

  // DEFECT (PIP 03:S2.2; the stated intent in migration 20260930103000 lines 96-99 is to never promote into a cancelled,
  // completed or expired session). The explicit RPC honours it, but the automatic promote_waitlist trigger does not
  // read sessions.status or end_at, so a seat freed in a cancelled session promotes the next waitlisted player.
  it.fails("DEFECT SES-FR-05/06: the automatic trigger path does not promote into a cancelled session", async () => {
    await db.exec(`INSERT INTO public.session_participants (session_id, user_id, status) VALUES
      ('${CANCELLED}', '${HOST}', 'joined'), ('${CANCELLED}', '${P1}', 'joined'), ('${CANCELLED}', '${P2}', 'waitlist');`);
    await db.exec(`UPDATE public.session_participants SET status = 'left' WHERE session_id = '${CANCELLED}' AND user_id = '${P1}';`);
    expect(await statusOf(CANCELLED, P2)).toBe("waitlist");
  });

  // The RPC has no caller check (who may invoke it is an owner question, recorded in lane-ver.md). This test pins only the
  // capacity guarantee, which holds for any authenticated caller: a full session is never overfilled.
  it("promotion never overfills a full session, whichever authenticated caller invokes it", async () => {
    const sid = await createSession(HOST, true, 2);
    await joinAs(P1, sid);
    await joinAs(P2, sid);
    expect(await promoteAs(P3, sid)).toBeNull();
    expect(await statusOf(sid, P2)).toBe("waitlist");
    expect((await rowsOf(sid)).filter((r) => r.status === "joined")).toHaveLength(2);
  });
});

describe("VER sessions T060 — direct inserts and grants", () => {
  it("an authenticated player cannot insert a participant row directly: the ACL refuses it, not only the row predicate", async () => {
    await expect(as(P1, `INSERT INTO public.session_participants (session_id, user_id, status) VALUES ('${LIVE_FULL}', '${P1}', 'joined');`))
      .rejects.toThrow(/permission denied/);
    expect(await statusOf(LIVE_FULL, P1)).toBeUndefined();
  });

  it("the promotion RPC is executable by authenticated and service_role and not by anon", async () => {
    const row = (await db.query<{ anon_can: boolean; auth_can: boolean; service_can: boolean }>(
      "SELECT has_function_privilege('anon', 'public.promote_next_waitlist_player(uuid)', 'EXECUTE') AS anon_can, " +
        "has_function_privilege('authenticated', 'public.promote_next_waitlist_player(uuid)', 'EXECUTE') AS auth_can, " +
        "has_function_privilege('service_role', 'public.promote_next_waitlist_player(uuid)', 'EXECUTE') AS service_can;",
    )).rows[0];
    expect(row).toEqual({ anon_can: false, auth_can: true, service_can: true });
  });

  // BLOCKED (PIP 03:S2.2 "runtime races need disposable DB proof"): two contenders promoted or joined at once must
  // serialize on the session row lock and seat at most one player. This needs two real connections; PGlite has one.
  it.todo("BLOCKED: concurrent join and promotion for the last seat seat at most one player (needs disposable multi-connection Postgres)");
});
