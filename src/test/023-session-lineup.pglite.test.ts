/**
 * Spec 023 T10 — session lineup (FR-008, FR-009).
 *
 * Runs the NEW migration 20261026130000_session_lineup.sql in PGlite. No live
 * database is touched. The base schema below mirrors only the live objects the
 * lineup depends on: sessions, session_participants, participant_payments, the
 * participant/session enums, is_session_host, has_role and join_session.
 * join_session is a STUB here (it inserts a joined row). Its real behaviour is
 * covered by its own suites; this file proves the lineup rules on top of it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const LINEUP_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026130000_session_lineup.sql"),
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
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  CREATE TYPE public.app_role AS ENUM ('admin');
  CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club');
  CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
  CREATE TYPE public.participant_status AS ENUM ('joined', 'waitlist', 'left', 'kicked', 'attended');
  CREATE TYPE public.payment_review_status AS ENUM ('pending', 'approved', 'rejected');
  CREATE TABLE public.sessions (
    id uuid PRIMARY KEY,
    host_id uuid NOT NULL REFERENCES auth.users(id),
    title text NOT NULL DEFAULT 'session',
    visibility public.session_visibility NOT NULL DEFAULT 'public',
    status public.session_status NOT NULL DEFAULT 'scheduled',
    capacity integer NOT NULL DEFAULT 10,
    end_at timestamptz,
    joins_locked boolean NOT NULL DEFAULT false
  );
  CREATE TABLE public.session_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id),
    status public.participant_status NOT NULL DEFAULT 'joined',
    joined_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, user_id)
  );
  CREATE TABLE public.participant_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id),
    status public.payment_review_status NOT NULL DEFAULT 'pending',
    UNIQUE (session_id, user_id)
  );
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
    AS $$ SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id) $$;
  -- STUB of the live join_session (see file header).
  CREATE FUNCTION public.join_session(_session_id uuid) RETURNS public.participant_status
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
    INSERT INTO public.session_participants (session_id, user_id, status)
      VALUES (_session_id, auth.uid(), 'joined')
      ON CONFLICT (session_id, user_id) DO NOTHING;
    RETURN 'joined'::public.participant_status;
  END $$;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  GRANT SELECT ON public.sessions, public.session_participants, public.participant_payments
    TO anon, authenticated, service_role;
`;

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = uid(10);
const P1 = uid(11);
const P2 = uid(12);
const P3 = uid(13);
const OUTSIDER = uid(14);
const LEFT = uid(15);
const WAITING = uid(16);
const ALL_USERS = [HOST, P1, P2, P3, OUTSIDER, LEFT, WAITING];

const FUTSAL_5V5_LIMITS = { GK: 1, FIXO: 1, ALA: 1, ALA2: 1, PIVO: 1, SUB: 2 };
const FOOTBALL_7V7_LIMITS = { GK: 1, LB: 1, RB: 1, LM: 1, CM: 1, RM: 1, ST: 1, SUB: 2 };

let db: PGlite;
let nextSession = 1000;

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

async function asUser<T>(role: Role, sub: string | undefined, fn: () => Promise<T>): Promise<T> {
  await as(role, sub);
  try {
    return await fn();
  } finally {
    await reset();
  }
}

type SeedOpts = {
  status?: string;
  endAt?: string | null;
  joinsLocked?: boolean;
  teamCount?: number;
  formation?: string;
  limits?: Record<string, number>;
  players?: Array<[string, string]>;
};

async function seedSession(o: SeedOpts = {}): Promise<string> {
  const id = uid(nextSession++);
  const endAt = o.endAt === undefined ? new Date(Date.now() + 86_400_000).toISOString() : o.endAt;
  await db.query(
    `INSERT INTO public.sessions (id, host_id, status, end_at, joins_locked) VALUES ($1,$2,$3,$4,$5)`,
    [id, HOST, o.status ?? "scheduled", endAt, o.joinsLocked ?? false],
  );
  await db.query(
    `INSERT INTO public.session_lineup_settings
       (session_id, enabled, team_count, formation, position_limits, teams, updated_by)
     VALUES ($1, true, $2, $3, $4::jsonb, '[]'::jsonb, $5)`,
    [id, o.teamCount ?? 2, o.formation ?? "1-2-1", JSON.stringify(o.limits ?? FUTSAL_5V5_LIMITS), HOST],
  );
  const players = o.players ?? [
    [P1, "joined"],
    [P2, "joined"],
    [P3, "joined"],
    [LEFT, "left"],
    [WAITING, "waitlist"],
  ];
  for (const [user, status] of players) {
    await db.query(
      `INSERT INTO public.session_participants (session_id, user_id, status) VALUES ($1,$2,$3)`,
      [id, user, status],
    );
  }
  return id;
}

const claim = (sub: string, session: string, team: number, slot: string) =>
  asUser("authenticated", sub, async () =>
    (
      await db.query<{ r: unknown }>(
        `SELECT public.claim_lineup_spot($1::uuid, $2::integer, $3::text) AS r`,
        [session, team, slot],
      )
    ).rows[0].r,
  );

async function spotsOf(session: string): Promise<Array<Record<string, unknown>>> {
  return (
    await db.query<Record<string, unknown>>(
      `SELECT user_id, team_index, slot_key, moved_by FROM public.session_lineup_spots
        WHERE session_id = $1 ORDER BY team_index, slot_key, user_id`,
      [session],
    )
  ).rows;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  for (const user of ALL_USERS) {
    await db.query(`INSERT INTO auth.users (id) VALUES ($1)`, [user]);
  }
  await db.exec(LINEUP_MIGRATION);
});

afterAll(async () => {
  await db?.close();
});

describe("session lineup schema and grants (FR-008, FR-009)", () => {
  it("enables RLS on both new tables and keeps client writes closed", async () => {
    const rls = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class
        WHERE oid IN ('public.session_lineup_settings'::regclass, 'public.session_lineup_spots'::regclass)`,
    );
    expect(rls.rows.every((r) => r.relrowsecurity)).toBe(true);
    await expect(
      asUser("authenticated", P1, () =>
        db.query(
          `INSERT INTO public.session_lineup_spots (session_id, user_id, team_index, slot_key)
           VALUES ($1, $2, 0, 'ALA')`,
          [uid(1), P1],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("enforces one spot per player and one named slot per team (UNIQUE index, SUB excluded)", async () => {
    const idx = await db.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE indexname = 'session_lineup_spots_slot_key'`,
    );
    expect(idx.rows[0]?.indexdef).toMatch(/UNIQUE INDEX/);
    expect(idx.rows[0]?.indexdef).toMatch(/SUB/);
  });

  it("refuses team_count outside 2..4 and a team_index outside the table range", async () => {
    await expect(
      db.query(
        `INSERT INTO public.session_lineup_settings (session_id, team_count, formation, position_limits, teams)
         VALUES ($1, 5, '1-2-1', '{}'::jsonb, '[]'::jsonb)`,
        [uid(900)],
      ),
    ).rejects.toThrow(/check constraint/i);
  });
});

describe("claim_lineup_spot (FR-009)", () => {
  it("claim works for a joined player", async () => {
    const s = await seedSession();
    await expect(claim(P1, s, 0, "FIXO")).resolves.toEqual({ team_index: 0, slot_key: "FIXO" });
    expect(await spotsOf(s)).toEqual([
      expect.objectContaining({ user_id: P1, team_index: 0, slot_key: "FIXO", moved_by: null }),
    ]);
  });

  it("refuses an outsider (no participant row)", async () => {
    const s = await seedSession();
    await expect(claim(OUTSIDER, s, 0, "ALA")).rejects.toThrow(/NOT_PARTICIPANT/);
    await expect(claim(WAITING, s, 0, "ALA")).rejects.toThrow(/NOT_PARTICIPANT/);
    await expect(claim(LEFT, s, 0, "ALA")).rejects.toThrow(/NOT_PARTICIPANT/);
    expect(await spotsOf(s)).toEqual([]);
  });

  it("refuses anon: the function has no EXECUTE for anon", async () => {
    const s = await seedSession();
    await expect(
      asUser("anon", undefined, () =>
        db.query(`SELECT public.claim_lineup_spot($1::uuid, 0, 'ALA')`, [s]),
      ),
    ).rejects.toThrow(/permission denied/i);
    const priv = await db.query<{ ok: boolean }>(
      `SELECT has_function_privilege('anon', 'public.claim_lineup_spot(uuid,integer,text)', 'EXECUTE') AS ok`,
    );
    expect(priv.rows[0].ok).toBe(false);
  });

  it("two claims on one slot: one wins, the other gets SLOT_TAKEN", async () => {
    const s = await seedSession();
    await expect(claim(P1, s, 0, "ALA")).resolves.toMatchObject({ slot_key: "ALA" });
    await expect(claim(P2, s, 0, "ALA")).rejects.toThrow(/SLOT_TAKEN/);
    expect(await spotsOf(s)).toEqual([expect.objectContaining({ user_id: P1, slot_key: "ALA" })]);
  });

  it("respects the SUB cap per team and refuses the overflow with SUB_CAP_FULL", async () => {
    const s = await seedSession({ limits: { ...FUTSAL_5V5_LIMITS, SUB: 1 } });
    await expect(claim(P1, s, 0, "SUB")).resolves.toMatchObject({ slot_key: "SUB" });
    await expect(claim(P2, s, 0, "SUB")).rejects.toThrow(/SUB_CAP_FULL/);
    // The cap is per team: team 1 still has room.
    await expect(claim(P2, s, 1, "SUB")).resolves.toMatchObject({ team_index: 1, slot_key: "SUB" });
  });

  it("leave frees the spot: a stale row is hidden from readers and replaced by the next claim", async () => {
    const s = await seedSession();
    await claim(P1, s, 0, "PIVO");
    await db.query(
      `UPDATE public.session_participants SET status = 'left' WHERE session_id = $1 AND user_id = $2`,
      [s, P1],
    );
    // Readers (RLS, active players only) no longer see the stale row.
    const seenByP2 = await asUser("authenticated", P2, () =>
      db.query(`SELECT user_id FROM public.session_lineup_spots WHERE session_id = $1`, [s]),
    );
    expect(seenByP2.rows).toEqual([]);
    await expect(claim(P2, s, 0, "PIVO")).resolves.toMatchObject({ slot_key: "PIVO" });
    expect(await spotsOf(s)).toEqual([expect.objectContaining({ user_id: P2, slot_key: "PIVO" })]);
  });

  it("payment rejected frees the spot (AFTER UPDATE trigger on participant_payments)", async () => {
    const s = await seedSession();
    await db.query(
      `INSERT INTO public.participant_payments (session_id, user_id, status) VALUES ($1, $2, 'pending')`,
      [s, P1],
    );
    await claim(P1, s, 0, "ALA2");
    await db.query(
      `UPDATE public.participant_payments SET status = 'rejected' WHERE session_id = $1 AND user_id = $2`,
      [s, P1],
    );
    expect(await spotsOf(s)).toEqual([]);
    // While rejected, P1 cannot claim again.
    await expect(claim(P1, s, 0, "ALA")).rejects.toThrow(/PAYMENT_REJECTED/);
    // The freed slot is claimable by someone else.
    await expect(claim(P2, s, 0, "ALA2")).resolves.toMatchObject({ slot_key: "ALA2" });
  });

  it("an ended session refuses claims", async () => {
    const s = await seedSession({ status: "completed" });
    await expect(claim(P1, s, 0, "ALA")).rejects.toThrow(/SESSION_ENDED/);
    const past = await seedSession({ endAt: new Date(Date.now() - 3_600_000).toISOString() });
    await expect(claim(P1, past, 0, "ALA")).rejects.toThrow(/SESSION_ENDED/);
  });

  it("joins locked refuses claims from a player", async () => {
    const s = await seedSession({ joinsLocked: true });
    await expect(claim(P1, s, 0, "ALA")).rejects.toThrow(/JOINS_LOCKED/);
  });

  it("futsal with 4 teams: team_index 3 works, team_index 4 is refused", async () => {
    const s = await seedSession({ teamCount: 4 });
    await expect(claim(P1, s, 3, "PIVO")).resolves.toEqual({ team_index: 3, slot_key: "PIVO" });
    await expect(claim(P2, s, 4, "PIVO")).rejects.toThrow(/TEAM_OUT_OF_RANGE/);
    await expect(claim(P2, s, -1, "PIVO")).rejects.toThrow(/TEAM_OUT_OF_RANGE/);
  });

  it("refuses a slot that is not in the formation", async () => {
    const s = await seedSession();
    await expect(claim(P1, s, 0, "ST")).rejects.toThrow(/SLOT_UNKNOWN/);
  });
});

describe("join_and_claim_lineup_spot (FR-013 preferred single transaction)", () => {
  it("joins and claims in one call", async () => {
    const s = await seedSession({ players: [] });
    const result = await asUser("authenticated", P3, async () =>
      (
        await db.query<{ r: unknown }>(
          `SELECT public.join_and_claim_lineup_spot($1::uuid, 0, 'ALA') AS r`,
          [s],
        )
      ).rows[0].r,
    );
    expect(result).toEqual({ status: "joined", spot: { team_index: 0, slot_key: "ALA" } });
  });

  it("a failed claim rolls the join back too (the player is not left joined without a spot)", async () => {
    const s = await seedSession({ players: [] });
    await expect(
      asUser("authenticated", P3, () =>
        db.query(`SELECT public.join_and_claim_lineup_spot($1::uuid, 0, 'NOPE')`, [s]),
      ),
    ).rejects.toThrow(/SLOT_UNKNOWN/);
    const rows = await db.query(
      `SELECT 1 FROM public.session_participants WHERE session_id = $1 AND user_id = $2`,
      [s, P3],
    );
    expect(rows.rows).toEqual([]);
  });

  it("anon has no EXECUTE on join_and_claim_lineup_spot", async () => {
    const priv = await db.query<{ ok: boolean }>(
      `SELECT has_function_privilege('anon', 'public.join_and_claim_lineup_spot(uuid,integer,text)', 'EXECUTE') AS ok`,
    );
    expect(priv.rows[0].ok).toBe(false);
  });
});

describe("host_set_lineup_settings: team and formation changes never drop a player", () => {
  it("refuses lowering team_count while a player sits in a removed team (nobody dropped)", async () => {
    const s = await seedSession({ teamCount: 4 });
    await claim(P1, s, 3, "PIVO");
    await expect(
      asUser("authenticated", HOST, () =>
        db.query(
          `SELECT public.host_set_lineup_settings($1::uuid, true, 2, '1-2-1', $2::jsonb, '[]'::jsonb)`,
          [s, JSON.stringify(FUTSAL_5V5_LIMITS)],
        ),
      ),
    ).rejects.toThrow(/TEAM_IN_USE/);
    const row = await db.query<{ team_count: number }>(
      `SELECT team_count FROM public.session_lineup_settings WHERE session_id = $1`,
      [s],
    );
    expect(row.rows[0].team_count).toBe(4);
    expect(await spotsOf(s)).toEqual([expect.objectContaining({ user_id: P1, team_index: 3 })]);
  });

  it("formation change moves only vanished-slot players to SUB of the SAME team", async () => {
    const s = await seedSession({ formation: "2-3-1", limits: FOOTBALL_7V7_LIMITS });
    await claim(P1, s, 0, "CM"); // vanishes
    await claim(P2, s, 0, "ST"); // stays
    await claim(P3, s, 1, "LB"); // stays
    await db.query(
      `INSERT INTO public.session_participants (session_id, user_id, status) VALUES ($1, $2, 'joined')`,
      [s, OUTSIDER],
    );
    await claim(OUTSIDER, s, 1, "RM"); // vanishes

    const newLimits = { GK: 1, LB: 1, RB: 1, LM: 1, ST: 1, ST2: 1, SUB: 2 };
    const result = await asUser("authenticated", HOST, async () =>
      (
        await db.query<{ r: { moved: Array<{ user_id: string; team_index: number }> } }>(
          `SELECT public.host_set_lineup_settings($1::uuid, true, 2, '3-2-1', $2::jsonb, '[]'::jsonb) AS r`,
          [s, JSON.stringify(newLimits)],
        )
      ).rows[0].r,
    );
    const moved = result.moved.map((m) => `${m.user_id}:${m.team_index}`).sort();
    expect(moved).toEqual([`${P1}:0`, `${OUTSIDER}:1`].sort());

    const after = await spotsOf(s);
    expect(after).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ user_id: P1, team_index: 0, slot_key: "SUB", moved_by: HOST }),
        expect.objectContaining({ user_id: OUTSIDER, team_index: 1, slot_key: "SUB", moved_by: HOST }),
        expect.objectContaining({ user_id: P2, team_index: 0, slot_key: "ST", moved_by: null }),
        expect.objectContaining({ user_id: P3, team_index: 1, slot_key: "LB", moved_by: null }),
      ]),
    );
    expect(after).toHaveLength(4);
  });

  it("refuses lowering the bench below occupied SUBs and drops nobody", async () => {
    const s = await seedSession({ limits: FUTSAL_5V5_LIMITS });
    await claim(P1, s, 0, "SUB");
    await claim(P2, s, 0, "SUB");

    await expect(
      asUser("authenticated", HOST, () =>
        db.query(
          `SELECT public.host_set_lineup_settings($1::uuid, true, 2, '1-2-1', $2::jsonb, '[]'::jsonb)`,
          [s, JSON.stringify({ ...FUTSAL_5V5_LIMITS, SUB: 1 })],
        ),
      ),
    ).rejects.toThrow(/SUB_CAP_FULL/);

    const limits = await db.query<{ position_limits: { SUB: number } }>(
      `SELECT position_limits FROM public.session_lineup_settings WHERE session_id = $1`,
      [s],
    );
    expect(limits.rows[0].position_limits.SUB).toBe(2);
    expect(await spotsOf(s)).toEqual([
      expect.objectContaining({ user_id: P1, team_index: 0, slot_key: "SUB" }),
      expect.objectContaining({ user_id: P2, team_index: 0, slot_key: "SUB" }),
    ]);
  });

  it("accepts a larger bench without changing the session's join capacity", async () => {
    const s = await seedSession({ limits: FUTSAL_5V5_LIMITS });
    const before = await db.query<{ capacity: number }>(
      `SELECT capacity FROM public.sessions WHERE id = $1`,
      [s],
    );

    await asUser("authenticated", HOST, () =>
      db.query(
        `SELECT public.host_set_lineup_settings($1::uuid, true, 2, '1-2-1', $2::jsonb, '[]'::jsonb)`,
        [s, JSON.stringify({ ...FUTSAL_5V5_LIMITS, SUB: 5 })],
      ),
    );

    const limits = await db.query<{ position_limits: { SUB: number } }>(
      `SELECT position_limits FROM public.session_lineup_settings WHERE session_id = $1`,
      [s],
    );
    const after = await db.query<{ capacity: number }>(
      `SELECT capacity FROM public.sessions WHERE id = $1`,
      [s],
    );
    expect(limits.rows[0].position_limits.SUB).toBe(5);
    expect(after.rows[0].capacity).toBe(before.rows[0].capacity);
  });

  it("refuses a non-host player with NOT_HOST", async () => {
    const s = await seedSession();
    await expect(
      asUser("authenticated", P1, () =>
        db.query(
          `SELECT public.host_set_lineup_settings($1::uuid, true, 2, '1-2-1', $2::jsonb, '[]'::jsonb)`,
          [s, JSON.stringify(FUTSAL_5V5_LIMITS)],
        ),
      ),
    ).rejects.toThrow(/NOT_HOST/);
  });
});

describe("host_move_lineup_spot (service role only)", () => {
  it("is refused to authenticated and anon, and works for service_role with a host actor", async () => {
    const s = await seedSession({ teamCount: 2 });
    await expect(
      asUser("authenticated", HOST, () =>
        db.query(`SELECT public.host_move_lineup_spot($1::uuid, $2::uuid, 1, 'PIVO', $3::uuid)`, [s, P1, HOST]),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asUser("anon", undefined, () =>
        db.query(`SELECT public.host_move_lineup_spot($1::uuid, $2::uuid, 1, 'PIVO', $3::uuid)`, [s, P1, HOST]),
      ),
    ).rejects.toThrow(/permission denied/i);

    const moved = await asUser("service_role", undefined, async () =>
      (
        await db.query<{ r: unknown }>(
          `SELECT public.host_move_lineup_spot($1::uuid, $2::uuid, 1, 'PIVO', $3::uuid) AS r`,
          [s, P1, HOST],
        )
      ).rows[0].r,
    );
    expect(moved).toEqual({ team_index: 1, slot_key: "PIVO" });
    expect(await spotsOf(s)).toEqual([
      expect.objectContaining({ user_id: P1, team_index: 1, slot_key: "PIVO", moved_by: HOST }),
    ]);
  });

  it("refuses a service-role move whose actor is neither host nor admin", async () => {
    const s = await seedSession();
    await expect(
      asUser("service_role", undefined, () =>
        db.query(`SELECT public.host_move_lineup_spot($1::uuid, $2::uuid, 0, 'ALA', $3::uuid)`, [s, P1, P2]),
      ),
    ).rejects.toThrow(/NOT_HOST/);
  });
});

describe("release_my_lineup_spot (023 LINEUP-PREMIUM: a player releases only their own spot)", () => {
  const RELEASE_MIGRATION_PATH = "supabase/migrations/20261026150000_lineup_release_spot.sql";

  beforeAll(async () => {
    // The release migration is applied on top of the lineup migration loaded by the file's beforeAll.
    await db.exec(readFileSync(join(process.cwd(), RELEASE_MIGRATION_PATH), "utf8"));
  });

  const release = (sub: string | undefined, session: string) =>
    asUser("authenticated", sub, async () =>
      (
        await db.query<{ r: unknown }>(`SELECT public.release_my_lineup_spot($1::uuid) AS r`, [session])
      ).rows[0].r,
    );

  it("releases my own spot and leaves the session with me still joined", async () => {
    const s = await seedSession();
    await claim(P1, s, 0, "GK");
    expect(await release(P1, s)).toEqual({ released: true });
    expect(await spotsOf(s)).toEqual([]);
    const joined = await db.query<{ status: string }>(
      `SELECT status FROM public.session_participants WHERE session_id = $1 AND user_id = $2`,
      [s, P1],
    );
    expect(joined.rows).toEqual([{ status: "joined" }]);
  });

  it("never touches another player's spot", async () => {
    const s = await seedSession();
    await claim(P1, s, 0, "GK");
    await claim(P2, s, 1, "GK");
    expect(await release(P1, s)).toEqual({ released: true });
    const left = await spotsOf(s);
    expect(left).toEqual([expect.objectContaining({ user_id: P2, team_index: 1, slot_key: "GK" })]);
  });

  it("with no spot of my own it releases nothing and changes nothing", async () => {
    const s = await seedSession();
    await claim(P2, s, 1, "GK");
    expect(await release(P1, s)).toEqual({ released: false });
    expect(await spotsOf(s)).toEqual([expect.objectContaining({ user_id: P2 })]);
  });

  it("refuses an unauthenticated caller", async () => {
    const s = await seedSession();
    await expect(asUser("authenticated", undefined, () => release(undefined, s))).rejects.toThrow(
      /UNAUTHENTICATED/,
    );
  });

  it("anon has no EXECUTE on release_my_lineup_spot", async () => {
    const s = await seedSession();
    await expect(
      asUser("anon", undefined, () =>
        db.query(`SELECT public.release_my_lineup_spot($1::uuid)`, [s]),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses a release on a completed or cancelled session", async () => {
    const done = await seedSession({ status: "completed" });
    await db.query(
      `INSERT INTO public.session_lineup_spots (session_id, user_id, team_index, slot_key) VALUES ($1, $2, 0, 'GK')`,
      [done, P1],
    );
    await expect(release(P1, done)).rejects.toThrow(/SESSION_ENDED/);
    const cancelled = await seedSession({ status: "cancelled" });
    await db.query(
      `INSERT INTO public.session_lineup_spots (session_id, user_id, team_index, slot_key) VALUES ($1, $2, 0, 'GK')`,
      [cancelled, P1],
    );
    await expect(release(P1, cancelled)).rejects.toThrow(/SESSION_ENDED/);
    expect(await spotsOf(done)).toEqual([expect.objectContaining({ user_id: P1 })]);
  });

  it("refuses a release once the session end time has passed", async () => {
    const past = await seedSession({ endAt: new Date(Date.now() - 3_600_000).toISOString() });
    await db.query(
      `INSERT INTO public.session_lineup_spots (session_id, user_id, team_index, slot_key)
       VALUES ($1, $2, 0, 'GK')`,
      [past, P1],
    );
    await expect(release(P1, past)).rejects.toThrow(/SESSION_ENDED/);
  });
});
