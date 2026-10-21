/**
 * Phase D lane D5 — session RSVP state machine, executed against PGlite.
 *
 * What is REAL here (not a source-string grep):
 *  - join_session: the live pg_get_functiondef snapshot in fixtures/join_session.live-2026-10-20.sql
 *    (includes the stable refusal codes SESSION_CLOSED / SESSION_LOCKED / PHONE_REQUIRED /
 *    CATEGORY_RESTRICTED produced by migrations 20260926100000 and 20261003106000).
 *  - promote_next_waitlist_player: the body from supabase/migrations/20260930103000_session_core_privacy_waitlist.sql.
 *  - xp_on_participant_change: the body from supabase/migrations/20260918100000_verified_attendance_xp.sql.
 *
 * What is STUBBED (documented so the evidence class stays honest):
 *  - guard_session_participant_update: a minimal stand-in that reproduces only the left -> joined/waitlist
 *    rejoin admission rule (the ilwir.join_authorized handshake) and the "no direct status change" denial.
 *    The live guard has more protected-field checks; they are not exercised here.
 *  - award_xp: records calls into xp_award_log instead of writing the real XP ledger.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const readRepo = (p: string) => readFileSync(join(root, p), "utf8");
const fixtureJoin = readFileSync(join(__dirname, "fixtures", "join_session.live-2026-10-20.sql"), "utf8");

/** Pull one CREATE OR REPLACE FUNCTION block out of a migration without executing the rest of the file. */
function extractFunction(file: string, name: string): string {
  const src = readRepo(file);
  const m = src.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!m) throw new Error(`function ${name} not found in ${file}`);
  return m[0];
}

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = 10;
const sid = (n: number) => `00000000-0000-4100-8000-${String(n).padStart(12, "0")}`;

let db: PGlite;

async function as(user: number | null) {
  await db.query("SELECT set_config('test.uid', $1, false)", [user === null ? "" : uid(user)]);
}

/** Calls join_session as `user`. Resolves the RPC status, or rejects with the RAISE message. */
async function joinAs(user: number, session: number): Promise<string> {
  await as(user);
  const r = await db.query<{ join_session: string }>("SELECT public.join_session($1::uuid) AS join_session", [sid(session)]);
  return r.rows[0].join_session;
}

async function rejectionOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("expected the call to be refused");
}

async function status(user: number, session: number): Promise<string | null> {
  const r = await db.query<{ status: string }>(
    "SELECT status::text AS status FROM public.session_participants WHERE session_id=$1 AND user_id=$2",
    [sid(session), uid(user)],
  );
  return r.rows[0]?.status ?? null;
}

async function rowCount(session: number, user: number): Promise<number> {
  const r = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM public.session_participants WHERE session_id=$1 AND user_id=$2",
    [sid(session), uid(user)],
  );
  return r.rows[0].n;
}

type SessOpts = {
  capacity?: number;
  gender?: "any" | "male" | "female";
  visibility?: "public" | "private";
  access?: "open" | "private";
  joinsLocked?: boolean;
  status?: "scheduled" | "live" | "completed" | "cancelled" | "ended";
  endAt?: string | null;
};

async function seedSession(n: number, o: SessOpts = {}) {
  await db.query(
    `INSERT INTO public.sessions(id, host_id, capacity, gender, visibility, access, joins_locked, status, start_at, end_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() + interval '1 day', $9)`,
    [
      sid(n),
      uid(HOST),
      o.capacity ?? 2,
      o.gender ?? "any",
      o.visibility ?? "public",
      o.access ?? "open",
      o.joinsLocked ?? false,
      o.status ?? "scheduled",
      o.endAt === undefined ? "2099-01-01T00:00:00Z" : o.endAt,
    ],
  );
}

async function seedProfile(n: number, gender: string | null, phone: string | null) {
  await db.query("INSERT INTO public.profiles(id, gender, phone) VALUES ($1, $2, $3)", [uid(n), gender, phone]);
}

async function seedParticipant(session: number, user: number, st: string, joinedAt = "2026-10-01T00:00:00Z") {
  await db.query(
    "INSERT INTO public.session_participants(session_id, user_id, status, joined_at) VALUES ($1, $2, $3::participant_status, $4)",
    [sid(session), uid(user), st, joinedAt],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.participant_status AS ENUM ('joined','attended','left','kicked','waitlist');
    CREATE TYPE public.session_visibility AS ENUM ('public','private','club');
    CREATE TYPE public.session_status AS ENUM ('scheduled','live','completed','cancelled','ended');
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, gender text, phone text);
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, capacity integer NOT NULL,
      gender text NOT NULL DEFAULT 'any', visibility public.session_visibility NOT NULL DEFAULT 'public',
      access text NOT NULL DEFAULT 'open', club_id uuid, joins_locked boolean NOT NULL DEFAULT false,
      status public.session_status NOT NULL DEFAULT 'scheduled', start_at timestamptz, end_at timestamptz
    );
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id),
      user_id uuid NOT NULL, status public.participant_status NOT NULL, joined_at timestamptz NOT NULL DEFAULT now(),
      attended_at timestamptz, UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.session_access_requests (session_id uuid, user_id uuid, status text);
    CREATE TABLE public.session_invites (session_id uuid, user_id uuid);
    CREATE TABLE public.xp_award_log (user_id uuid, amount int, reason text, ref_type text, ref_id uuid, meta jsonb);
    CREATE FUNCTION public.is_club_member(c uuid, u uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE FUNCTION public.has_session_invite(s uuid, u uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT EXISTS (SELECT 1 FROM public.session_invites WHERE session_id = s AND user_id = u) $$;

    -- Stand-in for guard_session_participant_update (see header). Keeps the join_authorized handshake.
    CREATE FUNCTION public.guard_session_participant_update() RETURNS trigger LANGUAGE plpgsql AS $guard$
    DECLARE actor uuid := auth.uid();
    BEGIN
      IF actor IS NULL THEN RETURN NEW; END IF; -- service/admin path (cancelParticipation uses the service role)
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        -- Rejoin admission: only join_session's own handshake may move left -> joined|waitlist.
        IF OLD.status = 'left' AND NEW.status IN ('joined','waitlist') AND OLD.user_id = actor
           AND current_setting('ilwir.join_authorized', true) = OLD.session_id::text || ':' || actor::text THEN
          RETURN NEW;
        END IF;
        RAISE EXCEPTION 'direct status change denied';
      END IF;
      RETURN NEW;
    END $guard$;
    CREATE TRIGGER trg_guard BEFORE UPDATE ON public.session_participants
      FOR EACH ROW EXECUTE FUNCTION public.guard_session_participant_update();

    CREATE FUNCTION public.award_xp(p_user uuid, p_amount int, p_reason text, p_ref_type text, p_ref_id uuid, p_meta jsonb DEFAULT '{}')
      RETURNS void LANGUAGE sql AS $$ INSERT INTO public.xp_award_log VALUES (p_user, p_amount, p_reason, p_ref_type, p_ref_id, p_meta) $$;
  `);
  // The live join_session body, then the real promotion and XP trigger bodies from their migrations.
  await db.exec(fixtureJoin);
  await db.exec(extractFunction("supabase/migrations/20260930103000_session_core_privacy_waitlist.sql", "promote_next_waitlist_player"));
  await db.exec(extractFunction("supabase/migrations/20260918100000_verified_attendance_xp.sql", "xp_on_participant_change"));
  await db.exec(`
    CREATE TRIGGER trg_xp AFTER INSERT OR UPDATE ON public.session_participants
      FOR EACH ROW EXECUTE FUNCTION public.xp_on_participant_change();
  `);
}, 60_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec(`
    DELETE FROM public.xp_award_log; DELETE FROM public.session_participants; DELETE FROM public.session_invites;
    DELETE FROM public.session_access_requests; DELETE FROM public.sessions; DELETE FROM public.profiles;
  `);
  await seedProfile(HOST, "male", "+60110000000");
});

describe("D5 join transitions (live join_session body)", () => {
  it("open session with a free seat: none -> joined, one row", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", "+60120000001");
    expect(await joinAs(20, 1)).toBe("joined");
    expect(await status(20, 1)).toBe("joined");
  });

  it("full session: none -> waitlist (a successful join, not an error)", async () => {
    await seedSession(1, { capacity: 1 });
    await seedParticipant(1, 21, "joined");
    await seedProfile(22, "male", "+60120000002");
    expect(await joinAs(22, 1)).toBe("waitlist");
    expect(await status(22, 1)).toBe("waitlist");
  });

  it("replay returns the existing status and never writes a second row", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", "+60120000001");
    expect(await joinAs(20, 1)).toBe("joined");
    expect(await joinAs(20, 1)).toBe("joined");
    expect(await rowCount(1, 20)).toBe(1);
  });

  it("kicked stays kicked: a re-call is refused and the row is not reactivated", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", "+60120000001");
    await seedParticipant(1, 20, "kicked");
    expect(await rejectionOf(joinAs(20, 1))).toMatch(/removed from this session/);
    expect(await status(20, 1)).toBe("kicked");
  });

  it("joins_locked: a non-host is refused with the stable SESSION_LOCKED code, nothing written", async () => {
    await seedSession(1, { capacity: 2, joinsLocked: true });
    await seedProfile(20, "male", "+60120000001");
    expect(await rejectionOf(joinAs(20, 1))).toBe("SESSION_LOCKED");
    expect(await rowCount(1, 20)).toBe(0);
  });

  it("joins_locked does not block the host (host is not a player)", async () => {
    await seedSession(1, { capacity: 2, joinsLocked: true });
    expect(await joinAs(HOST, 1)).toBe("joined");
  });

  it("phone required: a first join without a number is PHONE_REQUIRED with no row written", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", null);
    expect(await rejectionOf(joinAs(20, 1))).toBe("PHONE_REQUIRED");
    expect(await rowCount(1, 20)).toBe(0);
  });

  it("phone required: a whitespace-only number counts as missing", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", "   ");
    expect(await rejectionOf(joinAs(20, 1))).toBe("PHONE_REQUIRED");
  });

  it("category: a men-only session refuses an unset category with CATEGORY_RESTRICTED", async () => {
    await seedSession(1, { capacity: 2, gender: "male" });
    await seedProfile(20, null, "+60120000001");
    expect(await rejectionOf(joinAs(20, 1))).toBe("CATEGORY_RESTRICTED");
    expect(await rowCount(1, 20)).toBe(0);
  });

  it("category: a men-only session refuses a female profile; a male profile joins", async () => {
    await seedSession(1, { capacity: 2, gender: "male" });
    await seedProfile(20, "female", "+60120000001");
    await seedProfile(21, "male", "+60120000003");
    expect(await rejectionOf(joinAs(20, 1))).toBe("CATEGORY_RESTRICTED");
    expect(await joinAs(21, 1)).toBe("joined");
  });

  it("closed sessions: cancelled and ended both refuse with SESSION_CLOSED, nothing written", async () => {
    await seedSession(1, { capacity: 2, status: "cancelled" });
    await seedSession(2, { capacity: 2, endAt: "2020-01-01T00:00:00Z" });
    await seedProfile(20, "male", "+60120000001");
    expect(await rejectionOf(joinAs(20, 1))).toBe("SESSION_CLOSED");
    expect(await rejectionOf(joinAs(20, 2))).toBe("SESSION_CLOSED");
    expect(await rowCount(1, 20)).toBe(0);
    expect(await rowCount(2, 20)).toBe(0);
  });

  it("private session: no invite and no approved request is refused; an approved request joins", async () => {
    await seedSession(1, { capacity: 2, access: "private" });
    await seedProfile(20, "male", "+60120000001");
    expect(await rejectionOf(joinAs(20, 1))).toMatch(/Host approval required/);
    await db.query("INSERT INTO public.session_access_requests VALUES ($1, $2, 'approved')", [sid(1), uid(20)]);
    expect(await joinAs(20, 1)).toBe("joined");
  });

  it("anonymous call is refused before any read", async () => {
    await seedSession(1, { capacity: 2 });
    await as(null);
    await expect(db.query("SELECT public.join_session($1::uuid)", [sid(1)])).rejects.toThrow(/Not authenticated/);
  });
});

describe("D5 rejoin guard (left -> joined only through join_session)", () => {
  it("a player who left can rejoin through join_session", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", "+60120000001");
    await seedParticipant(1, 20, "left");
    expect(await joinAs(20, 1)).toBe("joined");
    expect(await status(20, 1)).toBe("joined");
  });

  it("a player cannot set their own status directly (negative control)", async () => {
    await seedSession(1, { capacity: 2 });
    await seedParticipant(1, 20, "left");
    await as(20);
    await expect(
      db.query("UPDATE public.session_participants SET status='joined' WHERE session_id=$1 AND user_id=$2", [sid(1), uid(20)]),
    ).rejects.toThrow(/direct status change denied/);
    expect(await status(20, 1)).toBe("left");
  });

  it("a player cannot self-promote attended", async () => {
    await seedSession(1, { capacity: 2 });
    await seedParticipant(1, 20, "joined");
    await as(20);
    await expect(
      db.query("UPDATE public.session_participants SET status='attended' WHERE session_id=$1 AND user_id=$2", [sid(1), uid(20)]),
    ).rejects.toThrow(/direct status change denied/);
  });
});

describe("D5 waitlist promotion on leave (promote_next_waitlist_player)", () => {
  it("a leave frees a seat and the oldest waitlister is promoted; the next one stays waitlisted", async () => {
    await seedSession(1, { capacity: 1 });
    await seedParticipant(1, 21, "joined");
    await seedParticipant(1, 22, "waitlist", "2026-10-02T00:00:00Z");
    await seedParticipant(1, 23, "waitlist", "2026-10-03T00:00:00Z");
    // Service-role leave, the same path cancelParticipation uses.
    await as(null);
    await db.query("UPDATE public.session_participants SET status='left' WHERE session_id=$1 AND user_id=$2", [sid(1), uid(21)]);
    const r = await db.query<{ promote_next_waitlist_player: string }>(
      "SELECT public.promote_next_waitlist_player($1::uuid) AS promote_next_waitlist_player",
      [sid(1)],
    );
    expect(r.rows[0].promote_next_waitlist_player).toBe(uid(22));
    expect(await status(22, 1)).toBe("joined");
    expect(await status(23, 1)).toBe("waitlist");
  });

  it("the oldest waitlister wins even when inserted out of order", async () => {
    await seedSession(1, { capacity: 1 });
    await seedParticipant(1, 23, "waitlist", "2026-10-03T00:00:00Z");
    await seedParticipant(1, 22, "waitlist", "2026-10-02T00:00:00Z");
    const r = await db.query<{ p: string }>("SELECT public.promote_next_waitlist_player($1::uuid) AS p", [sid(1)]);
    expect(r.rows[0].p).toBe(uid(22));
  });

  it("no promotion while the session is full (returns NULL, waitlist untouched)", async () => {
    await seedSession(1, { capacity: 1 });
    await seedParticipant(1, 21, "joined");
    await seedParticipant(1, 22, "waitlist");
    const r = await db.query<{ p: string | null }>("SELECT public.promote_next_waitlist_player($1::uuid) AS p", [sid(1)]);
    expect(r.rows[0].p).toBeNull();
    expect(await status(22, 1)).toBe("waitlist");
  });

  it("an attended player still holds the seat: the promotion recount includes attended (regression for the 2026-09-30 overfill)", async () => {
    await seedSession(1, { capacity: 1 });
    await seedParticipant(1, 21, "attended");
    await seedParticipant(1, 22, "waitlist");
    const r = await db.query<{ p: string | null }>("SELECT public.promote_next_waitlist_player($1::uuid) AS p", [sid(1)]);
    expect(r.rows[0].p).toBeNull();
    expect(await status(22, 1)).toBe("waitlist");
  });

  it("a cancelled session never promotes (waitlist is left as-is)", async () => {
    await seedSession(1, { capacity: 2, status: "cancelled" });
    await seedParticipant(1, 22, "waitlist");
    const r = await db.query<{ p: string | null }>("SELECT public.promote_next_waitlist_player($1::uuid) AS p", [sid(1)]);
    expect(r.rows[0].p).toBeNull();
    expect(await status(22, 1)).toBe("waitlist");
  });

  it("end to end: full -> waitlist -> leave -> promote -> the waitlister can then be seen as joined", async () => {
    await seedSession(1, { capacity: 1 });
    await seedProfile(21, "male", "+60120000001");
    await seedProfile(22, "male", "+60120000002");
    expect(await joinAs(21, 1)).toBe("joined");
    expect(await joinAs(22, 1)).toBe("waitlist");
    await as(null);
    await db.query("UPDATE public.session_participants SET status='left' WHERE session_id=$1 AND user_id=$2", [sid(1), uid(21)]);
    const r = await db.query<{ p: string }>("SELECT public.promote_next_waitlist_player($1::uuid) AS p", [sid(1)]);
    expect(r.rows[0].p).toBe(uid(22));
    expect(await status(22, 1)).toBe("joined");
  });
});

describe("D5 XP on attendance (xp_on_participant_change, verified stamp only)", () => {
  const xpRows = async (reason: string) =>
    (await db.query<{ amount: number; meta: unknown }>("SELECT amount, meta FROM public.xp_award_log WHERE reason=$1 ORDER BY amount", [reason])).rows;

  it("a join awards session_joined (20) once; the replay awards nothing more", async () => {
    await seedSession(1, { capacity: 2 });
    await seedProfile(20, "male", "+60120000001");
    await joinAs(20, 1);
    await joinAs(20, 1);
    expect(await xpRows("session_joined")).toHaveLength(1);
    expect(await xpRows("session_attended")).toHaveLength(0);
  });

  it("a QR-stamped attendance awards session_attended (40) with the verified provenance", async () => {
    await seedSession(1, { capacity: 2 });
    await db.query(
      "INSERT INTO public.session_participants(session_id,user_id,status,attended_at) VALUES ($1,$2,'attended', now())",
      [sid(1), uid(20)],
    );
    const rows = await xpRows("session_attended");
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe(40);
    expect(rows[0].meta).toEqual({ verified: true, provenance: "qr_backed" });
  });

  it("a host override (status attended, no stamp) earns nothing, and the later verified stamp earns exactly once", async () => {
    await seedSession(1, { capacity: 2 });
    await seedParticipant(1, 20, "joined");
    await as(null); // host-side writes go through the service path, not as the player
    await db.query("UPDATE public.session_participants SET status='attended' WHERE session_id=$1 AND user_id=$2", [sid(1), uid(20)]);
    expect(await xpRows("session_attended")).toHaveLength(0);
    await db.query("UPDATE public.session_participants SET attended_at=now() WHERE session_id=$1 AND user_id=$2", [sid(1), uid(20)]);
    expect(await xpRows("session_attended")).toHaveLength(1);
    // A re-stamp of an already attended row must not earn again.
    await db.query("UPDATE public.session_participants SET attended_at=now() WHERE session_id=$1 AND user_id=$2", [sid(1), uid(20)]);
    expect(await xpRows("session_attended")).toHaveLength(1);
  });
});
