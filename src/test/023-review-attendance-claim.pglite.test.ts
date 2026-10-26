/**
 * 023 / review attendance claim and attendance XP.
 *
 * A joined player who reviews a session (and did not scan the QR code) gets:
 *   - a labelled claim ("played, per review") that the host can see, and
 *   - attendance XP (reason review_attendance, 40) once the session is confirmed: free, or the
 *     participant's payment is approved. The claim never writes session_participants, never
 *     creates a session_attended row, and never counts as QR attendance.
 *
 * Every rule lives in public.apply_review_attendance(review_id). The triggers only call it.
 * Runs the real migrations against PGlite: 20261022097000 (session reviews), then the new
 * 20261026160000_session_attendance_claims.sql. Stubs only auth.uid() and the tables and helpers
 * the migrations call. LOCAL_TESTED evidence, not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const REVIEWS_MIGRATION = "supabase/migrations/20261022097000_session_reviews.sql";
const CLAIMS_MIGRATION = "supabase/migrations/20261026160000_session_attendance_claims.sql";
const reviewsSql = existsSync(join(root, REVIEWS_MIGRATION))
  ? readFileSync(join(root, REVIEWS_MIGRATION), "utf8")
  : "";
const claimsSql = readFileSync(join(root, CLAIMS_MIGRATION), "utf8");
const roleSql = readFileSync(
  join(root, "supabase/migrations/20261022092000_rpc_exposure_d10.sql"),
  "utf8",
);
const hostSql = readFileSync(
  join(root, "supabase/migrations/20260603053807_3f530cbf-6b92-49ae-98d3-e955d6b4cd6d.sql"),
  "utf8",
);
const xpSql = readFileSync(
  join(root, "supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql"),
  "utf8",
);
const categorySql = readFileSync(
  join(root, "supabase/migrations/20260512203234_26493c8a-8092-4e08-96fd-1dbafd92eb00.sql"),
  "utf8",
);
const rewardBoostSql = readFileSync(
  join(root, "supabase/migrations/20260904000000_exclude_flex_honours_from_rewards_and_boosts.sql"),
  "utf8",
);

function extractFunction(source: string, name: string): string {
  const m = source.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`),
  );
  if (!m) throw new Error(`function ${name} not found`);
  return m[0];
}

const HOST = "11111111-1111-4111-8111-111111111111";
const REVIEWER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MODERATOR = "44444444-4444-4444-8444-444444444444";
const ADMIN = "55555555-5555-4555-8555-555555555555";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const GUEST_HASH = "a".repeat(64);

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

async function addSession(
  id = SESSION,
  hostId = HOST,
  endAt = new Date(Date.now() - 2 * 86400000).toISOString(),
  feeCents = 0,
) {
  await db.query(
    `INSERT INTO public.sessions (id, host_id, end_at, fee_cents) VALUES ($1::uuid, $2::uuid, $3::timestamptz, $4::integer)`,
    [id, hostId, endAt, feeCents],
  );
}

async function addParticipant(
  sessionId: string,
  userId: string,
  status: "joined" | "waitlist" | "attended",
  attendedAt: string | null = status === "attended" ? new Date().toISOString() : null,
) {
  await db.query(
    `INSERT INTO public.session_participants (session_id, user_id, status, attended_at)
     VALUES ($1::uuid, $2::uuid, $3::public.participant_status, $4::timestamptz)`,
    [sessionId, userId, status, attendedAt],
  );
}

async function setPayment(
  sessionId: string,
  userId: string,
  status: "pending" | "approved" | "rejected",
) {
  await db.exec("RESET ROLE;");
  await db.query(
    `INSERT INTO public.participant_payments (session_id, user_id, status)
     VALUES ($1::uuid, $2::uuid, $3::public.payment_review_status)
     ON CONFLICT (session_id, user_id) DO UPDATE SET status = EXCLUDED.status`,
    [sessionId, userId, status],
  );
}

/** Submits as the current actor through the member RPC the app uses for a joined, unscanned player. */
async function submitMember(
  sessionId = SESSION,
  stars = 4,
  reviewText = "Good session, well run.",
) {
  const { rows } = await db.query<{ review_id: string }>(
    `SELECT public.submit_member_session_review($1::uuid, $2::integer, ARRAY['fair']::text[], $3::text, true) AS review_id`,
    [sessionId, stars, reviewText],
  );
  return rows[0].review_id;
}

async function claimsFor(sessionId: string, userId: string) {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ id: string; review_id: string; source: string }>(
    `SELECT id, review_id, source FROM public.session_attendance_claims WHERE session_id = $1::uuid AND user_id = $2::uuid`,
    [sessionId, userId],
  );
  return rows;
}

/** Net attendance XP for one player and session: every review_attendance row, grants and reversals. */
async function attendanceXp(sessionId: string, userId: string): Promise<number> {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ net: number }>(
    `SELECT COALESCE(SUM(amount), 0)::int AS net FROM public.xp_events
      WHERE user_id = $1::uuid AND reason = 'review_attendance' AND metadata->>'session_id' = $2::text`,
    [userId, sessionId],
  );
  return rows[0].net;
}

async function attendanceXpRows(sessionId: string, userId: string) {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ amount: number; category: string; ref_type: string }>(
    `SELECT amount, category::text AS category, ref_type FROM public.xp_events
      WHERE user_id = $1::uuid AND reason = 'review_attendance' AND metadata->>'session_id' = $2::text
      ORDER BY created_at, id`,
    [userId, sessionId],
  );
  return rows;
}

async function participantSnapshot(): Promise<string> {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ snap: string }>(
    `SELECT COALESCE(json_agg(row_to_json(sp) ORDER BY sp.session_id, sp.user_id)::text, '[]') AS snap
       FROM public.session_participants AS sp`,
  );
  return rows[0].snap;
}

async function moderate(
  actor: string,
  reviewId: string,
  status: string,
  reason = "Moderation test reason.",
) {
  await asActor(actor);
  return db.query(`SELECT public.moderate_session_review($1::uuid, $2::text, $3::text)`, [
    reviewId,
    status,
    reason,
  ]);
}

/** Staff pass the quick check on a pending review: the status becomes visible, which grants the XP. */
async function approve(reviewId: string) {
  return moderate(MODERATOR, reviewId, "visible", "Passed the quick check.");
}

async function applyAs(reviewId: string) {
  await asActor(null, "service_role");
  const { rows } = await db.query<{
    result: { claimed: boolean; xp_granted: boolean; reason: string };
  }>(`SELECT public.apply_review_attendance($1::uuid) AS result`, [reviewId]);
  await db.exec("RESET ROLE;");
  return rows[0].result;
}

async function rewardNet(userId: string): Promise<number> {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ net: number }>(
    `SELECT COALESCE(SUM(delta), 0)::int AS net FROM public.reward_points_ledger WHERE user_id = $1::uuid`,
    [userId],
  );
  return rows[0].net;
}

async function xpTotal(userId: string): Promise<number> {
  await db.exec("RESET ROLE;");
  const { rows } = await db.query<{ net: number }>(
    `SELECT COALESCE(SUM(amount), 0)::int AS net FROM public.xp_events WHERE user_id = $1::uuid`,
    [userId],
  );
  return rows[0].net;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);

    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','moderator','store_manager','tournament_manager','user');
    CREATE TYPE public.xp_reason AS ENUM ('session_joined','session_attended','session_hosted','mvp','prayer','streak_bonus','manual','boost_bonus','golden_session','golden_tier_bonus','flex_honours');
    CREATE TYPE public.xp_category AS ENUM ('barakah','brotherhood','activity','leadership','consistency');
    CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended');
    CREATE TYPE public.payment_review_status AS ENUM ('pending','approved','rejected');
    CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.sessions (id uuid PRIMARY KEY, host_id uuid NOT NULL, end_at timestamptz NOT NULL, fee_cents integer NOT NULL DEFAULT 0);
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL, user_id uuid NOT NULL, status public.participant_status NOT NULL,
      attended_at timestamptz, PRIMARY KEY (session_id, user_id)
    );
    CREATE TABLE public.participant_payments (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
      user_id uuid NOT NULL, status public.payment_review_status NOT NULL DEFAULT 'pending',
      created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (session_id, user_id)
    );
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, action text NOT NULL,
      resource_type text NOT NULL, resource_id text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.xp_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, amount integer NOT NULL CHECK (amount <> 0),
      reason public.xp_reason NOT NULL, ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(), category public.xp_category
    );
    CREATE UNIQUE INDEX xp_events_dedupe_idx ON public.xp_events (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL;
    CREATE TABLE public.reward_points_ledger (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, delta integer NOT NULL,
      source text NOT NULL, ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.xp_boosts (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      multiplier numeric NOT NULL, expires_at timestamptz NOT NULL, source text NOT NULL DEFAULT 'store'
    );
    GRANT SELECT ON public.admin_audit_log TO authenticated;
  `);
  await db.exec(extractFunction(roleSql, "has_role"));
  await db.exec(extractFunction(hostSql, "is_session_host"));
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec(extractFunction(categorySql, "xp_event_set_category"));
  await db.exec(extractFunction(rewardBoostSql, "xp_to_reward_points"));
  await db.exec(extractFunction(rewardBoostSql, "xp_events_apply_boost"));
  await db.exec(`
    CREATE TRIGGER xp_event_set_category_trg BEFORE INSERT ON public.xp_events
      FOR EACH ROW EXECUTE FUNCTION public.xp_event_set_category();
    CREATE TRIGGER trg_xp_to_reward_points AFTER INSERT ON public.xp_events
      FOR EACH ROW EXECUTE FUNCTION public.xp_to_reward_points();
    CREATE TRIGGER xp_events_apply_boost AFTER INSERT ON public.xp_events
      FOR EACH ROW EXECUTE FUNCTION public.xp_events_apply_boost();
  `);
  await db.exec(reviewsSql);
  await db.exec(claimsSql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`
    DELETE FROM public.session_attendance_claims;
    DELETE FROM public.xp_boosts; DELETE FROM public.reward_points_ledger; DELETE FROM public.xp_events;
    DELETE FROM public.admin_audit_log; DELETE FROM public.session_review_reports;
    DELETE FROM public.session_reviews; DELETE FROM public.participant_payments;
    DELETE FROM public.session_participants; DELETE FROM public.sessions;
    DELETE FROM public.user_roles; DELETE FROM auth.users;
  `);
  await db.exec(`
    INSERT INTO auth.users (id) VALUES ('${HOST}'), ('${REVIEWER}'), ('${OTHER}'), ('${MODERATOR}'), ('${ADMIN}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${HOST}', 'user'), ('${REVIEWER}', 'user'), ('${OTHER}', 'user'),
      ('${MODERATOR}', 'moderator'), ('${ADMIN}', 'admin');
  `);
});

describe("apply_review_attendance: the one entry point", () => {
  it("reports review_not_found for an unknown review and changes nothing", async () => {
    const result = await applyAs("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    expect(result).toEqual({ claimed: false, xp_granted: false, reason: "review_not_found" });
  });

  it("is a no-op for a guest review (no reviewer id): not_member, no claim, no XP", async () => {
    await addSession();
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO public.session_reviews (session_id, reviewer_id, host_id, stars, review_text, consent_public,
          reviewer_kind, verified_attendance, guest_name, guest_email_hash, status)
       VALUES ($1::uuid, NULL, $2::uuid, 5, 'Guest.', true, 'guest', false, 'Guest Name', $3, 'pending')
       RETURNING id`,
      [SESSION, HOST, GUEST_HASH],
    );
    const result = await applyAs(rows[0].id);
    expect(result).toEqual({ claimed: false, xp_granted: false, reason: "not_member" });
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await xpTotal(REVIEWER)).toBe(0);
  });

  it("grants the attendance XP exactly once when called twice directly", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);

    // The approval already granted it. Two direct calls must not add a second grant.
    const first = await applyAs(reviewId);
    const second = await applyAs(reviewId);
    expect(first).toEqual({ claimed: true, xp_granted: true, reason: "already_granted" });
    expect(second).toEqual({ claimed: true, xp_granted: true, reason: "already_granted" });
    expect(await attendanceXpRows(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("re-grants once when its XP is missing, and a second call adds nothing", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    await db.exec("RESET ROLE;");
    await db.exec(`DELETE FROM public.xp_events WHERE reason = 'review_attendance'`);

    expect(await applyAs(reviewId)).toEqual({ claimed: true, xp_granted: true, reason: "granted" });
    expect(await applyAs(reviewId)).toEqual({
      claimed: true,
      xp_granted: true,
      reason: "already_granted",
    });
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("is executable by service_role only: not by authenticated, anon or PUBLIC", async () => {
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{
      svc: boolean;
      auth: boolean;
      anon: boolean;
      pub: boolean;
      args: string;
    }>(
      `SELECT has_function_privilege('service_role', 'public.apply_review_attendance(uuid)', 'EXECUTE') AS svc,
              has_function_privilege('authenticated', 'public.apply_review_attendance(uuid)', 'EXECUTE') AS auth,
              has_function_privilege('anon', 'public.apply_review_attendance(uuid)', 'EXECUTE') AS anon,
              EXISTS (
                SELECT 1 FROM pg_proc p, aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
                 WHERE p.oid = 'public.apply_review_attendance(uuid)'::regprocedure
                   AND a.grantee = 0 AND a.privilege_type = 'EXECUTE'
              ) AS pub,
              pg_get_function_identity_arguments('public.apply_review_attendance(uuid)'::regprocedure) AS args`,
    );
    expect(rows[0]).toEqual({
      svc: true,
      auth: false,
      anon: false,
      pub: false,
      args: "p_review_id uuid",
    });
  });

  it("refuses a signed-in caller who calls it directly", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await asActor(REVIEWER);
    await expect(
      db.query(`SELECT public.apply_review_attendance($1::uuid)`, [reviewId]),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("a joined player's member review records a claim and attendance XP", () => {
  it("creates exactly one claim and one attendance XP row for a free session", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();

    const claims = await claimsFor(SESSION, REVIEWER);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ review_id: reviewId, source: "review" });
    // Still pending the quick check: the claim is live, the XP is held.
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);

    await approve(reviewId);
    const xp = await attendanceXpRows(SESSION, REVIEWER);
    expect(xp).toEqual([{ amount: 40, category: "activity", ref_type: "session_review" }]);
  });

  it("refuses a second review attempt, so a second claim or XP cannot appear", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    await expect(submitMember()).rejects.toThrow();

    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("the table itself refuses a second claim for the same player and session", async () => {
    await addSession();
    await addSession(SESSION_2);
    await addParticipant(SESSION, REVIEWER, "joined");
    await addParticipant(SESSION_2, REVIEWER, "joined");
    await asActor(REVIEWER);
    await submitMember(SESSION);
    await submitMember(SESSION_2);
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ review_id: string }>(
      `SELECT review_id FROM public.session_attendance_claims WHERE session_id = '${SESSION_2}'::uuid`,
    );
    await expect(
      db.query(
        `INSERT INTO public.session_attendance_claims (session_id, user_id, review_id, source)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'review')`,
        [SESSION, REVIEWER, rows[0].review_id],
      ),
    ).rejects.toThrow();
  });

  it("gives a waitlisted player a review (the RPC allows it) but no claim and no XP", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "waitlist");
    await asActor(REVIEWER);
    await submitMember();

    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
  });

  it("gives a player who checked in with QR a verified review, no claim and no review XP", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "attended");
    await asActor(REVIEWER);
    await submitMember();

    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ reviewer_kind: string }>(
      `SELECT reviewer_kind FROM public.session_reviews WHERE session_id = '${SESSION}'::uuid AND reviewer_id = '${REVIEWER}'::uuid`,
    );
    expect(rows[0].reviewer_kind).toBe("verified");
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
  });

  it("refuses the host their own session: no claim, no XP, even by a direct insert", async () => {
    await addSession();
    await addParticipant(SESSION, HOST, "joined");
    await asActor(HOST);
    await expect(submitMember()).rejects.toThrow(/host_cannot_review_own_session/);

    await db.exec("RESET ROLE;");
    await db.query(
      `INSERT INTO public.session_reviews (session_id, reviewer_id, host_id, stars, review_text, consent_public, reviewer_kind, verified_attendance, status)
       VALUES ($1::uuid, $2::uuid, $2::uuid, 5, 'Hosted.', true, 'member', false, 'pending')`,
      [SESSION, HOST],
    );
    expect(await claimsFor(SESSION, HOST)).toHaveLength(0);
    expect(await attendanceXp(SESSION, HOST)).toBe(0);
  });

  it("writes no claim and no XP when the RPC refuses the window (review after 14 days)", async () => {
    await addSession(SESSION, HOST, new Date(Date.now() - 15 * 86400000).toISOString());
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    await expect(submitMember()).rejects.toThrow(/review_window_closed/);

    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
  });
});

describe("attendance XP follows payment confirmation", () => {
  it("a paid session without host approval gets the claim but no XP (not_confirmed)", async () => {
    await addSession(SESSION, HOST, undefined, 1500);
    await addParticipant(SESSION, REVIEWER, "joined");
    await setPayment(SESSION, REVIEWER, "pending");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);

    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
    expect(await applyAs(reviewId)).toEqual({
      claimed: true,
      xp_granted: false,
      reason: "not_confirmed",
    });
  });

  it("the host approving the payment later grants the XP once", async () => {
    await addSession(SESSION, HOST, undefined, 1500);
    await addParticipant(SESSION, REVIEWER, "joined");
    await setPayment(SESSION, REVIEWER, "pending");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);

    await setPayment(SESSION, REVIEWER, "approved");
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
    expect(await attendanceXpRows(SESSION, REVIEWER)).toHaveLength(1);
  });

  it("a rejected payment after approval reverses the XP; the claim stays", async () => {
    await addSession(SESSION, HOST, undefined, 1500);
    await addParticipant(SESSION, REVIEWER, "joined");
    await setPayment(SESSION, REVIEWER, "approved");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);

    await setPayment(SESSION, REVIEWER, "rejected");
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
  });

  it("re-approving after a rejection grants the XP again, once", async () => {
    await addSession(SESSION, HOST, undefined, 1500);
    await addParticipant(SESSION, REVIEWER, "joined");
    await setPayment(SESSION, REVIEWER, "approved");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    await setPayment(SESSION, REVIEWER, "rejected");
    await setPayment(SESSION, REVIEWER, "approved");

    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });
});

describe("moderation reverses the attendance XP and restores it once", () => {
  it("hiding removes the claim and reverses the XP; restoring brings both back, once", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);

    await moderate(MODERATOR, reviewId, "hidden");
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);

    await moderate(MODERATOR, reviewId, "visible");
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("soft-deleting reverses the XP; an admin restore re-grants it once", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);

    await moderate(ADMIN, reviewId, "soft_delete");
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);

    await moderate(ADMIN, reviewId, "visible");
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("a review moved back to pending by staff gets its claim back; the XP waits for the check", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    await moderate(MODERATOR, reviewId, "hidden");
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);

    await db.exec("RESET ROLE;");
    await db.query(`UPDATE public.session_reviews SET status = 'pending' WHERE id = $1::uuid`, [
      reviewId,
    ]);
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);

    await approve(reviewId);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("a flagged review keeps its claim but its XP is reversed; approving it again restores the XP", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);

    await moderate(MODERATOR, reviewId, "flagged");
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(1);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);

    await approve(reviewId);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(40);
  });

  it("purging a deleted review removes its claim; the XP stays reversed", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    await moderate(ADMIN, reviewId, "soft_delete");
    await moderate(ADMIN, reviewId, "purge");

    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
    await db.exec("RESET ROLE;");
    const { rows } = await db.query(`SELECT id FROM public.session_reviews WHERE id = $1::uuid`, [
      reviewId,
    ]);
    expect(rows).toHaveLength(0);
  });

  it("a review inserted already hidden writes no claim and no XP", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await db.exec("RESET ROLE;");
    await db.query(
      `INSERT INTO public.session_reviews (session_id, reviewer_id, host_id, stars, review_text, consent_public, reviewer_kind, verified_attendance, status)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 3, 'Hidden on arrival.', false, 'member', false, 'hidden')`,
      [SESSION, REVIEWER, HOST],
    );
    expect(await claimsFor(SESSION, REVIEWER)).toHaveLength(0);
    expect(await attendanceXp(SESSION, REVIEWER)).toBe(0);
  });

  it("reversal also takes back the boost bonus and the reward points, so both net to zero", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await db.exec("RESET ROLE;");
    await db.query(
      `INSERT INTO public.xp_boosts (user_id, multiplier, expires_at) VALUES ($1::uuid, 1.5, now() + interval '30 days')`,
      [REVIEWER],
    );
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);
    // 40 XP grant + 20 boost companion; 4 + 2 reward points.
    expect(await xpTotal(REVIEWER)).toBe(60);
    expect(await rewardNet(REVIEWER)).toBe(6);

    await moderate(MODERATOR, reviewId, "hidden");
    expect(await xpTotal(REVIEWER)).toBe(0);
    expect(await rewardNet(REVIEWER)).toBe(0);

    await moderate(MODERATOR, reviewId, "visible");
    expect(await xpTotal(REVIEWER)).toBe(60);
    expect(await rewardNet(REVIEWER)).toBe(6);
  });
});

describe("the claim is readable only by its claimant, the host and staff", () => {
  async function seedClaim() {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    await submitMember();
  }

  it("is invisible to an unrelated signed-in player", async () => {
    await seedClaim();
    await asActor(OTHER);
    const { rows } = await db.query(`SELECT id FROM public.session_attendance_claims`);
    expect(rows).toHaveLength(0);
  });

  it("is readable by the claimant, the host and staff", async () => {
    await seedClaim();
    for (const actor of [REVIEWER, HOST, MODERATOR]) {
      await asActor(actor);
      const { rows } = await db.query(`SELECT id, user_id FROM public.session_attendance_claims`);
      expect(rows, `actor ${actor}`).toHaveLength(1);
    }
  });

  it("gives anon no access at all", async () => {
    await seedClaim();
    await asActor(null, "anon");
    await expect(db.query(`SELECT id FROM public.session_attendance_claims`)).rejects.toThrow(
      /permission denied/i,
    );
  });

  it("does not expose the review id to a signed-in player (column allowlist)", async () => {
    await seedClaim();
    await asActor(REVIEWER);
    await expect(
      db.query(`SELECT review_id FROM public.session_attendance_claims`),
    ).rejects.toThrow(/permission denied/i);
  });

  it("refuses every direct write from a signed-in player", async () => {
    await seedClaim();
    await asActor(REVIEWER);
    await expect(db.query(`DELETE FROM public.session_attendance_claims`)).rejects.toThrow(
      /permission denied/i,
    );
    await expect(
      db.query(`UPDATE public.session_attendance_claims SET source = 'review'`),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      db.query(
        `INSERT INTO public.session_attendance_claims (session_id, user_id, review_id) VALUES ($1::uuid, $2::uuid, gen_random_uuid())`,
        [SESSION_2, OTHER],
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("keeps the trigger functions away from signed-in and anon roles", async () => {
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ anon: boolean; auth: boolean }>(
      `SELECT has_function_privilege('anon', 'public.claim_attendance_from_review()', 'EXECUTE') AS anon,
              has_function_privilege('authenticated', 'public.claim_attendance_from_review()', 'EXECUTE') AS auth`,
    );
    expect(rows[0]).toEqual({ anon: false, auth: false });
  });
});

describe("the claim and its XP never become QR attendance", () => {
  it("leaves session_participants byte-identical through review, hide and restore", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await addParticipant(SESSION, OTHER, "attended");
    const before = await participantSnapshot();

    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await moderate(MODERATOR, reviewId, "hidden");
    await moderate(MODERATOR, reviewId, "visible");

    expect(await participantSnapshot()).toBe(before);
  });

  it("writes no session_attended row: the review XP has its own reason and category", async () => {
    await addSession();
    await addParticipant(SESSION, REVIEWER, "joined");
    await asActor(REVIEWER);
    const reviewId = await submitMember();
    await approve(reviewId);

    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.xp_events WHERE user_id = '${REVIEWER}'::uuid AND reason = 'session_attended'`,
    );
    expect(rows[0].n).toBe(0);
    expect(await attendanceXpRows(SESSION, REVIEWER)).toEqual([
      { amount: 40, category: "activity", ref_type: "session_review" },
    ]);
  });
});

describe("the claims migration is additive and leaves the attendance and XP authority alone", () => {
  it("starts with the required lock_timeout line", () => {
    const firstLine = claimsSql.split("\n").find((line) => line.trim().length > 0);
    expect(firstLine).toBe("SET lock_timeout = '8s';");
  });

  it("never writes or alters session_participants or sessions", () => {
    expect(claimsSql).not.toMatch(/ALTER TABLE\s+public\.session_participants/i);
    expect(claimsSql).not.toMatch(/ALTER TABLE\s+public\.sessions\b/i);
    expect(claimsSql).not.toMatch(
      /(UPDATE|INSERT INTO|DELETE FROM)\s+public\.session_participants/i,
    );
    expect(claimsSql).not.toMatch(/(UPDATE|DELETE FROM)\s+public\.sessions\b/i);
  });

  it("does not touch the existing review XP trigger, the submit RPCs or the moderation RPC", () => {
    expect(claimsSql).not.toMatch(/xp_on_session_review_created/);
    expect(claimsSql).not.toMatch(/CREATE OR REPLACE FUNCTION public\.submit_/);
    expect(claimsSql).not.toMatch(/CREATE OR REPLACE FUNCTION public\.moderate_/);
  });

  it("never grants session_attended: the review XP reason is review_attendance", () => {
    expect(claimsSql).toMatch(/ADD VALUE IF NOT EXISTS 'review_attendance'/);
    expect(claimsSql).not.toMatch(/'session_attended'/);
  });

  it("gives every trigger and helper function a fixed search_path and SECURITY DEFINER", () => {
    for (const name of [
      "apply_review_attendance",
      "claim_attendance_from_review",
      "release_attendance_claim_for_review",
      "apply_review_attendance_on_payment",
    ]) {
      const body = claimsSql.match(
        new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`),
      );
      expect(body, name).not.toBeNull();
      expect(body![0]).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
    }
  });
});
