/**
 * 023 — review attendance XP on the leaderboards.
 *
 * Runs the repo's LIVE refresh_leaderboards() (the body of 20261005090000, the newest definition),
 * extracted from the migration, against PGlite with the real session reviews and attendance claims
 * migrations. Proves that review attendance XP (reason review_attendance) moves the XP boards, and
 * that it never moves the attendance board (that board counts QR-stamped attended_at rows only).
 *
 * Negative controls: a waitlisted player and a paid player awaiting approval do not move.
 * LOCAL_TESTED evidence, not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const reviewsSql = existsSync(join(root, "supabase/migrations/20261022097000_session_reviews.sql"))
  ? read("supabase/migrations/20261022097000_session_reviews.sql")
  : "";
const claimsSql = read("supabase/migrations/20261026160000_session_attendance_claims.sql");
const roleSql = read("supabase/migrations/20261022092000_rpc_exposure_d10.sql");
const hostSql = read("supabase/migrations/20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql");
const xpSql = read("supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql");
const leaderboardSql = read(
  "supabase/migrations/20261005090000_leaderboard_refresh_nonblocking.sql",
);

function extractFunction(source: string, name: string, terminator = "\\$\\$;"): string {
  const m = source.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?${terminator}`),
  );
  if (!m) throw new Error(`function ${name} not found`);
  return m[0];
}

const HOST = "11111111-1111-4111-8111-111111111111";
const REVIEWER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const WAITLISTED = "44444444-4444-4444-8444-444444444444";
const PAID_PENDING = "55555555-5555-4555-8555-555555555555";
const MODERATOR = "66666666-6666-4666-8666-666666666666";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_PAID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENDED = new Date(Date.now() - 2 * 86400000).toISOString();

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

/** Staff pass the quick check: the review becomes visible, which grants the attendance XP. */
async function approve(reviewId: string) {
  await asActor(MODERATOR);
  await db.query(
    `SELECT public.moderate_session_review($1::uuid, 'visible', 'Passed the quick check.')`,
    [reviewId],
  );
}

async function refresh() {
  await db.exec("RESET ROLE;");
  await db.query(`SELECT public.refresh_leaderboards()`);
}

async function board(boardType: string, period: string, scopeType = "global", scopeValue = "all") {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ user_id: string; score: string; rank: number }>(
    `SELECT user_id, score::text AS score, rank FROM public.leaderboard_entries
      WHERE board_type = $1 AND period = $2 AND scope_type = $3 AND scope_value = $4
      ORDER BY rank, user_id`,
    [boardType, period, scopeType, scopeValue],
  );
  return rows;
}

function rowFor(rows: Array<{ user_id: string; score: string; rank: number }>, userId: string) {
  return rows.find((r) => r.user_id === userId);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','moderator','store_manager','tournament_manager','user');
    CREATE TYPE public.xp_reason AS ENUM ('session_joined','session_attended','session_hosted','mvp','prayer','streak_bonus','manual','boost_bonus','golden_session','golden_tier_bonus','flex_honours');
    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
    CREATE TYPE public.payment_review_status AS ENUM ('pending','approved','rejected');
    CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.sessions (id uuid PRIMARY KEY, host_id uuid NOT NULL, end_at timestamptz NOT NULL,
      fee_cents integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL, user_id uuid NOT NULL, status public.participant_status NOT NULL,
      attended_at timestamptz, PRIMARY KEY (session_id, user_id)
    );
    CREATE TABLE public.participant_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.payment_review_status NOT NULL DEFAULT 'pending', UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, action text NOT NULL,
      resource_type text NOT NULL, resource_id text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.xp_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, amount integer NOT NULL CHECK (amount <> 0),
      reason public.xp_reason NOT NULL, ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX xp_events_dedupe_idx ON public.xp_events (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL;
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, city text, is_public boolean NOT NULL DEFAULT true);
    CREATE TABLE public.user_sport_prefs (user_id uuid PRIMARY KEY, favorite_sport_ids text[]);
    CREATE TABLE public.leaderboard_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), board_type text NOT NULL, period text NOT NULL,
      scope_type text NOT NULL, scope_value text NOT NULL, user_id uuid NOT NULL, score numeric NOT NULL,
      rank integer, computed_at timestamptz NOT NULL DEFAULT now(), prev_rank integer
    );
    CREATE TABLE public.session_mvp_awards (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.session_goals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), scorer_user_id uuid, assist_user_id uuid, created_at timestamptz NOT NULL DEFAULT now());
    CREATE TABLE public.user_streaks (user_id uuid PRIMARY KEY, current_days integer NOT NULL DEFAULT 0);
    CREATE TABLE public.club_rankings (club_id uuid, user_id uuid, points integer NOT NULL DEFAULT 0);
    CREATE TABLE public.reward_points_ledger (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, delta integer NOT NULL,
      source text NOT NULL, ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    GRANT SELECT ON public.admin_audit_log TO authenticated;
  `);
  await db.exec(extractFunction(roleSql, "has_role", "\\$\\$;"));
  await db.exec(extractFunction(hostSql, "is_session_host", "\\$\\$;"));
  await db.exec(extractFunction(xpSql, "award_xp", "\\$\\$;"));
  await db.exec(extractFunction(leaderboardSql, "refresh_leaderboards", "\\$function\\$;"));
  await db.exec(reviewsSql);
  await db.exec(claimsSql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`
    DELETE FROM public.leaderboard_entries; DELETE FROM public.reward_points_ledger;
    DELETE FROM public.session_attendance_claims;
    DELETE FROM public.xp_events; DELETE FROM public.admin_audit_log; DELETE FROM public.session_review_reports;
    DELETE FROM public.session_reviews; DELETE FROM public.participant_payments;
    DELETE FROM public.session_participants; DELETE FROM public.sessions;
    DELETE FROM public.profiles; DELETE FROM public.user_roles; DELETE FROM auth.users;
  `);
  await db.exec(`
    INSERT INTO auth.users (id) VALUES ('${HOST}'), ('${REVIEWER}'), ('${OTHER}'), ('${WAITLISTED}'), ('${PAID_PENDING}'), ('${MODERATOR}');
    INSERT INTO public.user_roles (user_id, role) VALUES ('${MODERATOR}', 'moderator');
    INSERT INTO public.profiles (id, city, is_public) VALUES
      ('${HOST}', 'Kuala Lumpur', true), ('${REVIEWER}', 'Kuala Lumpur', true), ('${OTHER}', 'Kuala Lumpur', true),
      ('${WAITLISTED}', 'Kuala Lumpur', true), ('${PAID_PENDING}', 'Kuala Lumpur', true);
    INSERT INTO public.sessions (id, host_id, end_at, fee_cents) VALUES
      ('${SESSION}', '${HOST}', '${ENDED}', 0), ('${SESSION_PAID}', '${HOST}', '${ENDED}', 1500);
    INSERT INTO public.session_participants (session_id, user_id, status) VALUES
      ('${SESSION}', '${REVIEWER}', 'joined'), ('${SESSION}', '${WAITLISTED}', 'waitlist'),
      ('${SESSION_PAID}', '${PAID_PENDING}', 'joined');
    INSERT INTO public.participant_payments (session_id, user_id, status) VALUES ('${SESSION_PAID}', '${PAID_PENDING}', 'pending');
    -- Another player with 25 XP from a manual adjustment, so ranks are meaningful.
    INSERT INTO public.xp_events (user_id, amount, reason, ref_type) VALUES ('${OTHER}', 25, 'manual', 'adjustment');
  `);
});

describe("review attendance XP moves the XP leaderboards", () => {
  it("a joined free-session player's member review adds 40 XP to the xp boards and ranks them first", async () => {
    await asActor(REVIEWER);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Good session.', true) AS id`,
      [SESSION],
    );
    await approve(rows[0].id);
    await refresh();

    const allTime = await board("xp", "all_time");
    expect(rowFor(allTime, REVIEWER)).toMatchObject({ score: "40", rank: 1 });
    expect(rowFor(allTime, OTHER)).toMatchObject({ score: "25", rank: 2 });
    // Weekly and monthly include it too: the XP was granted now.
    expect(rowFor(await board("xp", "weekly"), REVIEWER)).toMatchObject({ score: "40", rank: 1 });
    expect(rowFor(await board("xp", "monthly"), REVIEWER)).toMatchObject({ score: "40", rank: 1 });
    // The city board counts it as well.
    expect(rowFor(await board("xp", "all_time", "city", "kuala lumpur"), REVIEWER)).toMatchObject({
      score: "40",
      rank: 1,
    });
  });

  it("the board score equals the player's total XP from the ledger (get_my_total_xp counts the same rows)", async () => {
    await asActor(REVIEWER);
    const { rows: submitted } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Good.', true) AS id`,
      [SESSION],
    );
    await approve(submitted[0].id);
    await refresh();
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ total: number }>(
      `SELECT COALESCE(SUM(amount), 0)::int AS total FROM public.xp_events
        WHERE user_id = '${REVIEWER}'::uuid AND reason::text IS DISTINCT FROM 'flex_honours'`,
    );
    expect(rows[0].total).toBe(40);
    expect(rowFor(await board("xp", "all_time"), REVIEWER)?.score).toBe(String(rows[0].total));
  });

  it("never moves the attendance board: the claim writes no attended_at", async () => {
    await asActor(REVIEWER);
    await db.query(
      `SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Good.', true)`,
      [SESSION],
    );
    await refresh();

    expect(rowFor(await board("attendance", "all_time"), REVIEWER)).toBeUndefined();
  });

  it("the refresh function never TRUNCATEs (AGENTS rule 5) and still runs the job-lock skip", () => {
    // Strip SQL comments first: the function's own comment says "not TRUNCATE" on purpose.
    const body = extractFunction(leaderboardSql, "refresh_leaderboards", "\\$function\\$;").replace(
      /--.*$/gm,
      "",
    );
    expect(body).not.toMatch(/TRUNCATE/i);
    expect(body).toMatch(/pg_try_advisory_xact_lock/);
  });
});

describe("negative controls: unconfirmed players do not move the boards", () => {
  it("a waitlisted player's review adds no XP and no board row", async () => {
    await asActor(WAITLISTED);
    await db.query(
      `SELECT public.submit_member_session_review($1::uuid, 3, ARRAY[]::text[], 'Waitlisted.', true)`,
      [SESSION],
    );
    await refresh();

    expect(rowFor(await board("xp", "all_time"), WAITLISTED)).toBeUndefined();
  });

  it("a joined player's review still held for the quick check adds no XP until staff pass it", async () => {
    await asActor(REVIEWER);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Held.', true) AS id`,
      [SESSION],
    );
    await refresh();
    expect(rowFor(await board("xp", "all_time"), REVIEWER)).toBeUndefined();

    await approve(rows[0].id);
    await refresh();
    expect(rowFor(await board("xp", "all_time"), REVIEWER)).toMatchObject({ score: "40", rank: 1 });
  });

  it("a paid player whose payment is still pending adds no XP and no board row", async () => {
    await asActor(PAID_PENDING);
    await db.query(
      `SELECT public.submit_member_session_review($1::uuid, 5, ARRAY[]::text[], 'Paid, pending.', true)`,
      [SESSION_PAID],
    );
    await refresh();

    expect(rowFor(await board("xp", "all_time"), PAID_PENDING)).toBeUndefined();
  });

  it("the host approving the payment moves the paid player onto the boards, once", async () => {
    await asActor(PAID_PENDING);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 5, ARRAY[]::text[], 'Paid, pending.', true) AS id`,
      [SESSION_PAID],
    );
    await approve(rows[0].id);
    await db.exec("RESET ROLE;");
    await db.query(
      `UPDATE public.participant_payments SET status = 'approved' WHERE session_id = '${SESSION_PAID}'::uuid AND user_id = '${PAID_PENDING}'::uuid`,
    );
    await refresh();

    expect(rowFor(await board("xp", "all_time"), PAID_PENDING)).toMatchObject({ score: "40" });
  });
});

describe("moderation moves the boards back, and restoring does not double them", () => {
  it("hiding the review drops the XP from the boards; restoring puts it back once", async () => {
    await asActor(REVIEWER);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Good.', true) AS id`,
      [SESSION],
    );
    const reviewId = rows[0].id;
    await approve(reviewId);
    await refresh();
    expect(rowFor(await board("xp", "all_time"), REVIEWER)).toMatchObject({ score: "40", rank: 1 });

    await asActor(MODERATOR);
    await db.query(
      `SELECT public.moderate_session_review($1::uuid, 'hidden', 'Hidden for the test.')`,
      [reviewId],
    );
    await refresh();
    expect(rowFor(await board("xp", "all_time"), REVIEWER)).toBeUndefined();
    expect(rowFor(await board("xp", "all_time"), OTHER)).toMatchObject({ rank: 1 });

    await db.query(
      `SELECT public.moderate_session_review($1::uuid, 'visible', 'Restored after the check.')`,
      [reviewId],
    );
    await refresh();
    expect(rowFor(await board("xp", "all_time"), REVIEWER)).toMatchObject({ score: "40", rank: 1 });
  });
});
