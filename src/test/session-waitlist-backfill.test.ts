import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

/**
 * SB-15 (022 T297 = 007 T040): two "Out" events must never fill one free seat
 * twice (contract C5).
 *
 * What is REAL: the shipped `promote_next_waitlist_player` body from
 * 20260930103000_session_core_privacy_waitlist.sql (the latest definition), run
 * unmodified. The pre-20260930 body from
 * 20260823190500_atomic_waitlist_promotion.sql is loaded into a second database
 * as the negative control.
 *
 * What PGlite cannot prove: concurrency. It is single-connection, so
 * `FOR UPDATE` / `FOR UPDATE SKIP LOCKED` are pinned from the SQL text, not by
 * racing two transactions. The sequential control below is what this suite can
 * actually execute: promote, then promote again, and no second player is
 * seated. Two real connections on a disposable Postgres remain the only way to
 * prove the lock itself — that stays BLOCKED, never PASS.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */

const MIGRATIONS = resolve(process.cwd(), "supabase/migrations");
const CURRENT = "20260930103000_session_core_privacy_waitlist.sql";
const LEGACY = "20260823190500_atomic_waitlist_promotion.sql";

const SID = "44444444-4444-4444-8444-444444444444";
const SEAT = "55555555-5555-4555-8555-555555555553";
const W1 = "55555555-5555-4555-8555-555555555551";
const W2 = "55555555-5555-4555-8555-555555555552";
const W3 = "55555555-5555-4555-8555-555555555554";

function bodyOf(file: string): string {
  const source = readFileSync(resolve(MIGRATIONS, file), "utf8");
  const at = source.indexOf("CREATE OR REPLACE FUNCTION public.promote_next_waitlist_player");
  if (at < 0) throw new Error(`promotion RPC not found in ${file}`);
  // Everything from the function to EOF carries the ACL statements with it, so
  // the privilege pin below runs against the shipped grants rather than the
  // PostgreSQL default (EXECUTE to PUBLIC).
  return source
    .slice(at)
    .replace(/^NOTIFY pgrst.*$/m, "")
    .replace(/^COMMIT;\s*$/m, "");
}

const CURRENT_BODY = bodyOf(CURRENT);
const LEGACY_BODY = bodyOf(LEGACY);

const SCHEMA = `
  CREATE ROLE anon;
  CREATE ROLE authenticated;
  CREATE ROLE service_role;
  CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
  CREATE TYPE public.session_status AS ENUM ('scheduled','live','completed','cancelled','ended');
  CREATE TABLE public.sessions (
    id uuid PRIMARY KEY,
    capacity integer NOT NULL,
    status public.session_status NOT NULL DEFAULT 'scheduled',
    end_at timestamptz
  );
  CREATE TABLE public.session_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES public.sessions(id),
    user_id uuid NOT NULL,
    status public.participant_status NOT NULL DEFAULT 'joined',
    joined_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, user_id)
  );
`;

let db: PGlite;
let legacy: PGlite;

async function bootstrap(instance: PGlite, fnBody: string): Promise<void> {
  await instance.exec(SCHEMA);
  await instance.exec(fnBody);
}

/** One free seat, one holder, two waitlisted players. */
async function seedOneFreeSeat(): Promise<void> {
  await db.exec(`
    TRUNCATE public.session_participants, public.sessions;
    INSERT INTO public.sessions (id, capacity, status, end_at)
      VALUES ('${SID}', 1, 'scheduled', now() + interval '2 hours');
    INSERT INTO public.session_participants (session_id, user_id, status, joined_at) VALUES
      ('${SID}', '${SEAT}', 'joined',   now() - interval '3 hours'),
      ('${SID}', '${W1}',   'waitlist', now() - interval '2 hours'),
      ('${SID}', '${W2}',   'waitlist', now() - interval '1 hour');
  `);
}

async function promote(instance: PGlite, sessionId: string): Promise<string | null> {
  const { rows } = await instance.query<{ p: string | null }>(
    "SELECT public.promote_next_waitlist_player($1::uuid) AS p",
    [sessionId],
  );
  return rows[0].p;
}

async function roster(
  instance: PGlite,
  sessionId: string,
): Promise<Array<{ user_id: string; status: string }>> {
  const { rows } = await instance.query<{ user_id: string; status: string }>(
    `SELECT user_id, status::text AS status
       FROM public.session_participants
      WHERE session_id = $1
      ORDER BY user_id`,
    [sessionId],
  );
  return rows;
}

beforeAll(async () => {
  db = new PGlite();
  legacy = new PGlite();
  await bootstrap(db, CURRENT_BODY);
  await bootstrap(legacy, LEGACY_BODY);
}, 60_000);

beforeEach(async () => {
  await seedOneFreeSeat();
  await legacy.exec(`
    TRUNCATE public.session_participants, public.sessions;
    INSERT INTO public.sessions (id, capacity, status, end_at)
      VALUES ('${SID}', 1, 'scheduled', now() + interval '2 hours');
    INSERT INTO public.session_participants (session_id, user_id, status, joined_at) VALUES
      ('${SID}', '${SEAT}', 'joined',   now() - interval '3 hours'),
      ('${SID}', '${W1}',   'waitlist', now() - interval '2 hours'),
      ('${SID}', '${W2}',   'waitlist', now() - interval '1 hour');
  `);
});

afterAll(async () => {
  await db?.close();
  await legacy?.close();
});

describe("SB-15 — one free seat is filled once", () => {
  it("two sequential Out events promote exactly one waitlister; the second finds the seat taken", async () => {
    // Out #1: the seated player releases the only place.
    await db.query("UPDATE public.session_participants SET status = 'left' WHERE user_id = $1", [
      SEAT,
    ]);

    const first = await promote(db, SID);
    expect(first).toBe(W1);

    // Out #2 is a second promotion attempt against the same freed place.
    const second = await promote(db, SID);
    expect(second).toBeNull();

    expect(await roster(db, SID)).toEqual([
      { user_id: W1, status: "joined" },
      { user_id: W2, status: "waitlist" },
      { user_id: SEAT, status: "left" },
    ]);
  });

  it("picks the oldest waitlister, then the lowest participant-row id on a joined_at tie", async () => {
    await db.exec(`
      UPDATE public.sessions SET capacity = 3 WHERE id = '${SID}';
      DELETE FROM public.session_participants WHERE status = 'waitlist';
      INSERT INTO public.session_participants (id, session_id, user_id, status, joined_at) VALUES
        ('00000000-0000-4000-8000-000000000003', '${SID}', '${W3}', 'waitlist', '2026-10-28T09:00:00Z'),
        ('00000000-0000-4000-8000-000000000001', '${SID}', '${W1}', 'waitlist', '2026-10-28T09:00:00Z'),
        ('00000000-0000-4000-8000-000000000002', '${SID}', '${W2}', 'waitlist', '2026-10-28T09:00:00Z');
    `);

    expect(await promote(db, SID)).toBe(W1);
    expect(await promote(db, SID)).toBe(W2);
    expect(await promote(db, SID)).toBeNull();
  });

  it("an attended seat occupies capacity: joined + attended is the count, not joined alone", async () => {
    await db.exec(`
      UPDATE public.session_participants SET status = 'attended' WHERE user_id = '${SEAT}';
      UPDATE public.sessions SET capacity = 1 WHERE id = '${SID}';
    `);

    expect(await promote(db, SID)).toBeNull();
    expect(await roster(db, SID)).toEqual([
      { user_id: W1, status: "waitlist" },
      { user_id: W2, status: "waitlist" },
      { user_id: SEAT, status: "attended" },
    ]);
  });

  it("NEGATIVE CONTROL: the pre-20260930 body overfills the same fixture", async () => {
    // If this ever passes with the legacy body, the attended-seat test above is
    // not actually exercising the fix and the suite has gone blind.
    await legacy.exec(
      `UPDATE public.session_participants SET status = 'attended' WHERE user_id = '${SEAT}';
       UPDATE public.sessions SET capacity = 1 WHERE id = '${SID}';`,
    );
    expect(await promote(legacy, SID)).toBe(W1);
  });

  it("never promotes into a cancelled, completed or expired session", async () => {
    for (const [label, patch] of [
      ["cancelled", "status = 'cancelled', end_at = now() + interval '2 hours'"],
      ["completed", "status = 'completed', end_at = now() + interval '2 hours'"],
      ["expired", "status = 'scheduled', end_at = now() - interval '1 minute'"],
    ] as const) {
      await db.exec(`
        TRUNCATE public.session_participants;
        UPDATE public.sessions SET ${patch} WHERE id = '${SID}';
        INSERT INTO public.session_participants (session_id, user_id, status) VALUES
          ('${SID}', '${W1}', 'waitlist');
      `);
      expect(await promote(db, SID), label).toBeNull();
    }
  });

  it("returns null when a place is free but the waitlist is empty", async () => {
    await db.exec(`DELETE FROM public.session_participants WHERE status = 'waitlist'`);
    expect(await promote(db, SID)).toBeNull();
  });

  it("refuses an unknown session (P0002) and a null id (22023)", async () => {
    await expect(promote(db, "66666666-6666-4666-8666-666666666666")).rejects.toThrow(
      /Session not found/,
    );
    await expect(promote(db, null as unknown as string)).rejects.toThrow(/Session id required/);
  });

  it("is executable by authenticated and service_role, never by anon", async () => {
    const { rows } = await db.query<{ anon_can: boolean; auth_can: boolean; service_can: boolean }>(
      `SELECT has_function_privilege('anon', 'public.promote_next_waitlist_player(uuid)', 'EXECUTE') AS anon_can,
              has_function_privilege('authenticated', 'public.promote_next_waitlist_player(uuid)', 'EXECUTE') AS auth_can,
              has_function_privilege('service_role', 'public.promote_next_waitlist_player(uuid)', 'EXECUTE') AS service_can`,
    );
    expect(rows[0]).toEqual({ anon_can: false, auth_can: true, service_can: true });
  });
});

describe("SB-15 — the concurrency guard that PGlite cannot execute", () => {
  it("pins the session row lock and the SKIP LOCKED candidate pick in the shipped SQL", () => {
    // The lock is the whole guarantee: without FOR UPDATE on the session row,
    // two connections can both read active < capacity. Without SKIP LOCKED the
    // second waiter blocks on the participant row instead of moving on.
    expect(CURRENT_BODY).toContain("FOR UPDATE;");
    expect(CURRENT_BODY).toContain("FOR UPDATE SKIP LOCKED;");
    expect(CURRENT_BODY).toMatch(/status IN \('joined', 'attended'\)/);
    expect(CURRENT_BODY).toContain("SECURITY DEFINER");
    expect(CURRENT_BODY).toContain("SET search_path = ''");
    // Control: the legacy body has neither the attended recount nor the
    // terminal-status guard, so the two bodies are genuinely different and the
    // pins above are not matching boilerplate.
    expect(LEGACY_BODY).not.toContain("v_status NOT IN ('scheduled', 'live')");
    expect(LEGACY_BODY).not.toMatch(/status IN \('joined', 'attended'\)/);
  });
});
