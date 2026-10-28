/**
 * 022 T291 / spec 007 T027 (FR-013) — flipping `include_host` changes the
 * participant count by exactly one.
 *
 * What is REAL here:
 *  - the shipped `set_session_include_host` body, read straight out of
 *    supabase/migrations/20261028110000_session_include_host_seat.sql;
 *  - the real `participant_status` members and the `(session_id, user_id)`
 *    uniqueness the live table carries;
 *  - the counting predicate the shipped `get_session_occupancy` uses, pinned
 *    from its own migration text below.
 *
 * What is STUBBED (stated so the evidence class stays honest):
 *  - the surrounding tables are a minimal copy of the live shape, not the full
 *    schema; RLS is not exercised (the function is service-role only).
 *  - PGlite is one connection, so the FOR UPDATE lock is asserted from the
 *    shipped SQL text, not from two live transactions.
 *
 * Known limit, pinned deliberately: an `attended` host row is history and is
 * never deleted by the flip, so a session the host already attended does not
 * lose a seat when the setting changes afterwards.
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const SEAT_MIGRATION = "supabase/migrations/20261028110000_session_include_host_seat.sql";
const OCCUPANCY_MIGRATION = "supabase/migrations/20260926120000_session_occupancy_aggregate.sql";
const seatSql = readFileSync(join(root, SEAT_MIGRATION), "utf8");
const occupancySql = readFileSync(join(root, OCCUPANCY_MIGRATION), "utf8");

const SESSION = "11111111-1111-4111-8111-111111111111";
const OTHER_SESSION = "22222222-2222-4222-8222-222222222222";
const HOST = "33333333-3333-4333-8333-333333333333";
const PLAYER = "44444444-4444-4444-8444-444444444444";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');

    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY,
      host_id uuid NOT NULL,
      include_host boolean NOT NULL DEFAULT true,
      capacity integer,
      status text NOT NULL DEFAULT 'scheduled',
      start_at timestamptz NOT NULL DEFAULT now(),
      end_at timestamptz
    );

    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL,
      status public.participant_status NOT NULL DEFAULT 'joined',
      joined_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (session_id, user_id)
    );
  `);
  await db.exec(seatSql);
});

beforeEach(async () => {
  await db.exec(`DELETE FROM public.session_participants; DELETE FROM public.sessions;`);
  await db.query(
    `INSERT INTO public.sessions (id, host_id, include_host) VALUES ($1, $2, true), ($3, $2, false)`,
    [SESSION, HOST, OTHER_SESSION],
  );
});

async function seat(sessionId: string, userId: string, status = "joined") {
  await db.query(
    `INSERT INTO public.session_participants (session_id, user_id, status)
     VALUES ($1, $2, $3::public.participant_status)`,
    [sessionId, userId, status],
  );
}

/** Exactly the predicate the shipped occupancy aggregate counts. */
async function seatCount(sessionId: string): Promise<number> {
  const res = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.session_participants
      WHERE session_id = $1 AND status IN ('joined','attended')`,
    [sessionId],
  );
  return res.rows[0].n;
}

async function flip(sessionId: string, include: boolean, actor = HOST) {
  const res = await db.query<{ changed: boolean; seated: boolean }>(
    `SELECT changed, seated FROM public.set_session_include_host($1, $2, $3)`,
    [sessionId, include, actor],
  );
  return res.rows[0];
}

describe("the count predicate matches the shipped occupancy function", () => {
  it("get_session_occupancy counts persisted joined and attended rows", () => {
    expect(occupancySql).toMatch(/p\.status IN \('joined', 'attended'\)/);
  });
});

describe("set_session_include_host", () => {
  it("removes the host seat and drops the count by exactly one", async () => {
    await seat(SESSION, HOST);
    await seat(SESSION, PLAYER);
    expect(await seatCount(SESSION)).toBe(2);

    const result = await flip(SESSION, false);

    expect(result).toEqual({ changed: true, seated: false });
    expect(await seatCount(SESSION)).toBe(1);
  });

  it("adds the host seat and raises the count by exactly one", async () => {
    await seat(OTHER_SESSION, PLAYER);
    expect(await seatCount(OTHER_SESSION)).toBe(1);

    const result = await flip(OTHER_SESSION, true);

    expect(result).toEqual({ changed: true, seated: true });
    expect(await seatCount(OTHER_SESSION)).toBe(2);
  });

  it("is a no-op on a repeated flip", async () => {
    await seat(SESSION, HOST);
    await seat(SESSION, PLAYER);
    await flip(SESSION, false);

    const second = await flip(SESSION, false);

    expect(second).toEqual({ changed: false, seated: false });
    expect(await seatCount(SESSION)).toBe(1);
  });

  it("re-seats a host whose row had been left", async () => {
    await seat(OTHER_SESSION, PLAYER);
    await seat(OTHER_SESSION, HOST, "left");

    await flip(OTHER_SESSION, true);

    const rows = await db.query<{ status: string }>(
      `SELECT status::text FROM public.session_participants WHERE session_id = $1 AND user_id = $2`,
      [OTHER_SESSION, HOST],
    );
    expect(rows.rows[0].status).toBe("joined");
    expect(await seatCount(OTHER_SESSION)).toBe(2);
  });

  it("never deletes an attended row", async () => {
    await seat(SESSION, HOST, "attended");
    await seat(SESSION, PLAYER);
    expect(await seatCount(SESSION)).toBe(2);

    await flip(SESSION, false);

    // The setting changed, but attendance is history: the row stays.
    expect(await seatCount(SESSION)).toBe(2);
    const hostRow = await db.query<{ status: string }>(
      `SELECT status::text FROM public.session_participants WHERE session_id = $1 AND user_id = $2`,
      [SESSION, HOST],
    );
    expect(hostRow.rows[0].status).toBe("attended");
  });

  it("refuses an actor who is not the host", async () => {
    await expect(flip(SESSION, false, PLAYER)).rejects.toThrow(/NOT_SESSION_HOST/);
  });

  it("refuses a missing session", async () => {
    await expect(flip("99999999-9999-4999-8999-999999999999", false)).rejects.toThrow(
      /SESSION_NOT_FOUND/,
    );
  });

  it("locks the session row and runs as definer", () => {
    expect(seatSql).toContain("SECURITY DEFINER");
    expect(seatSql).toContain("SET search_path = ''");
    expect(seatSql).toMatch(/FROM public\.sessions s\s+WHERE s\.id = p_session_id\s+FOR UPDATE/);
    expect(seatSql).toContain("GRANT EXECUTE ON FUNCTION public.set_session_include_host");
    expect(seatSql).toContain("TO service_role");
    expect(seatSql).not.toMatch(/GRANT EXECUTE[\s\S]*TO authenticated/);
  });
});
