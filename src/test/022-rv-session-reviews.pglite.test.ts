/**
 * 022 / lane RV / T140 — session review RPCs, executed against PGlite.
 *
 * The migration body is real. The fixtures stub auth.uid() and the minimum
 * existing session, attendance, role, and audit tables needed to exercise it.
 * This is LOCAL_TESTED evidence, not LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022097000_session_reviews.sql";
const migrationPath = join(root, MIGRATION);
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";
const roleSql = readFileSync(join(root, "supabase/migrations/20261022092000_rpc_exposure_d10.sql"), "utf8");
const xpSql = readFileSync(join(root, "supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql"), "utf8");

function extractFunction(source: string, name: string): string {
  const m = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!m) throw new Error(`function ${name} not found`);
  return m[0];
}

const HOST = "11111111-1111-4111-8111-111111111111";
const REVIEWER = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const MODERATOR = "44444444-4444-4444-8444-444444444444";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

async function addSession(id = SESSION, hostId = HOST, endAt = new Date(Date.now() - 2 * 86400000).toISOString()) {
  await db.query(
    `INSERT INTO public.sessions (id, host_id, end_at) VALUES ($1::uuid, $2::uuid, $3::timestamptz)`,
    [id, hostId, endAt],
  );
}

async function addAttendance(sessionId = SESSION, userId = REVIEWER, attendedAt: string | null = new Date().toISOString()) {
  await db.query(
    `INSERT INTO public.session_participants (session_id, user_id, status, attended_at)
     VALUES ($1::uuid, $2::uuid, 'attended', $3::timestamptz)`,
    [sessionId, userId, attendedAt],
  );
}

async function submit(
  sessionId = SESSION,
  stars = 5,
  reviewText = "Well organised and a good level of play.",
  consent = true,
) {
  return db.query<{ review_id: string }>(
    `SELECT public.submit_session_review($1::uuid, $2::integer, ARRAY['organised','good level']::text[], $3::text, $4::boolean) AS review_id`,
    [sessionId, stars, reviewText, consent],
  );
}

async function seedReview({
  id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  sessionId = SESSION,
  reviewerId = REVIEWER,
  hostId = HOST,
  status = "visible",
  consent = true,
}: {
  id?: string;
  sessionId?: string;
  reviewerId?: string;
  hostId?: string;
  status?: string;
  consent?: boolean;
} = {}) {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO public.session_reviews (id, session_id, reviewer_id, host_id, stars, tags, review_text, consent_public, status, verified_attendance)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 4, ARRAY['fair'], 'Good session.', $5, $6, true)
     RETURNING id`,
    [id, sessionId, reviewerId, hostId, consent, status],
  );
  return rows[0].id;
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
    CREATE TYPE public.xp_reason AS ENUM ('session_joined','session_attended','session_hosted','mvp','prayer','streak_bonus','manual');
    CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.sessions (id uuid PRIMARY KEY, host_id uuid NOT NULL, end_at timestamptz NOT NULL);
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL,
      attended_at timestamptz, PRIMARY KEY (session_id, user_id)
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
    GRANT SELECT ON public.admin_audit_log TO authenticated;
  `);
  await db.exec(extractFunction(roleSql, "has_role"));
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec(sql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`DELETE FROM public.xp_events; DELETE FROM public.admin_audit_log; DELETE FROM public.session_review_reports; DELETE FROM public.session_reviews; DELETE FROM public.session_participants; DELETE FROM public.sessions; DELETE FROM public.user_roles; DELETE FROM auth.users;`);
  await db.exec(`
    INSERT INTO auth.users (id) VALUES ('${HOST}'), ('${REVIEWER}'), ('${OTHER}'), ('${MODERATOR}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${HOST}', 'user'), ('${REVIEWER}', 'user'), ('${OTHER}', 'user'), ('${MODERATOR}', 'moderator');
  `);
});

describe("submit_session_review", () => {
  it("stores the authenticated reviewer and derived host after QR attendance", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);

    const { rows } = await submit();
    await db.exec("RESET ROLE;");
    const saved = await db.query<{ reviewer_id: string; host_id: string; stars: number; consent_public: boolean }>(
      `SELECT reviewer_id, host_id, stars, consent_public FROM public.session_reviews WHERE id = $1::uuid`,
      [rows[0].review_id],
    );

    expect(saved.rows[0]).toMatchObject({ reviewer_id: REVIEWER, host_id: HOST, stars: 5, consent_public: true });
    // host_id is not in the authenticated column allowlist, so this read runs as the owner.
  });

  it("rejects unauthenticated callers", async () => {
    await addSession();
    await addAttendance();
    await asActor(null);
    await expect(submit()).rejects.toThrow();
  });

  it("rejects a caller without a participant row", async () => {
    await addSession();
    await asActor(REVIEWER);
    await expect(submit()).rejects.toThrow();
  });

  it("rejects attendance without the server-stamped QR timestamp", async () => {
    await addSession();
    await addAttendance(SESSION, REVIEWER, null);
    await asActor(REVIEWER);
    await expect(submit()).rejects.toThrow();
  });

  it("rejects reviews more than 14 days after the session ended", async () => {
    await addSession(SESSION, HOST, new Date(Date.now() - 15 * 86400000).toISOString());
    await addAttendance();
    await asActor(REVIEWER);
    await expect(submit()).rejects.toThrow();
  });

  it("rejects host self-reviews", async () => {
    await addSession();
    await addAttendance(SESSION, HOST);
    await asActor(HOST);
    await expect(submit()).rejects.toThrow();
  });

  it("rejects stars outside the 1–5 range", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);
    await expect(submit(SESSION, 6)).rejects.toThrow();
  });

  it("rejects email, phone, and profanity from review text", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);

    await expect(submit(SESSION, 5, "Email me at player@example.com")).rejects.toThrow();
    await expect(submit(SESSION, 5, "Call me on +60 12-345 6789")).rejects.toThrow();
    await expect(submit(SESSION, 5, "This was shit")).rejects.toThrow();
  });

  it("enforces one review per session and reviewer", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);
    await submit();
    await expect(submit()).rejects.toThrow();
  });
});

describe("session review access and moderation", () => {
  it("refuses anon any read of session_reviews, because anon holds no grant on the table", async () => {
    // Replaces the earlier test that let anon read visible+consented rows
    // through a table-wide GRANT SELECT TO anon, authenticated.
    await addSession();
    await seedReview();
    await asActor(null, "anon");

    await expect(db.query(`SELECT id FROM public.session_reviews`)).rejects.toThrow(/permission denied/i);
  });

  it("lets a signed-in non-owner read only visible reviews with public consent", async () => {
    await addSession();
    await addSession(SESSION_2);
    const visible = await seedReview();
    await seedReview({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", sessionId: SESSION_2, consent: false });
    const ownHidden = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    await seedReview({ id: ownHidden, sessionId: SESSION_2, reviewerId: OTHER, status: "hidden" });
    await asActor(OTHER);

    const { rows } = await db.query<{ id: string }>(`SELECT id FROM public.session_reviews ORDER BY id`);
    // OTHER sees the public visible row, and their own hidden row; nothing else.
    expect(rows.map((row) => row.id)).toEqual([visible, ownHidden]);
  });

  it("allows the reviewer to read their own non-public review", async () => {
    await addSession();
    const privateId = await seedReview({ consent: false, status: "hidden" });
    await asActor(REVIEWER);

    const { rows } = await db.query<{ id: string }>(`SELECT id FROM public.session_reviews`);
    expect(rows.map((row) => row.id)).toContain(privateId);
  });

  it("allows staff to read hidden and non-public reviews", async () => {
    await addSession();
    await addSession(SESSION_2);
    const visible = await seedReview();
    const privateId = await seedReview({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", sessionId: SESSION_2, consent: false, status: "hidden" });
    await asActor(MODERATOR);

    const { rows } = await db.query<{ id: string }>(`SELECT id FROM public.session_reviews ORDER BY id`);
    expect(rows.map((row) => row.id)).toEqual([visible, privateId].sort());
  });

  it("allows a host one reply and rejects a second reply", async () => {
    await addSession();
    const reviewId = await seedReview();
    await asActor(HOST);

    await db.query(`SELECT public.reply_session_review($1::uuid, $2::text)`, [reviewId, "Thanks for the feedback."]);
    await expect(
      db.query(`SELECT public.reply_session_review($1::uuid, $2::text)`, [reviewId, "A second reply."]),
    ).rejects.toThrow();
  });

  it("rejects replies from anyone other than the session host", async () => {
    await addSession();
    const reviewId = await seedReview();
    await asActor(OTHER);

    await expect(db.query(`SELECT public.reply_session_review($1::uuid, $2::text)`, [reviewId, "Not the host."])).rejects.toThrow();
  });

  it("accepts one private report per other authenticated reviewer", async () => {
    await addSession();
    const reviewId = await seedReview();
    await asActor(OTHER);

    const first = await db.query<{ report_id: string }>(
      `SELECT public.report_session_review($1::uuid, $2::text) AS report_id`,
      [reviewId, "Contains private contact details"],
    );
    await expect(
      db.query(`SELECT public.report_session_review($1::uuid, $2::text)`, [reviewId, "Repeated report"]),
    ).rejects.toThrow();
    await asActor(REVIEWER);
    await expect(
      db.query(`SELECT public.report_session_review($1::uuid, $2::text)`, [reviewId, "Cannot report own review"]),
    ).rejects.toThrow();
    await asActor(MODERATOR);
    const { rows } = await db.query<{ id: string; reporter_id: string; review_id: string }>(
      `SELECT id, reporter_id, review_id FROM public.session_review_reports`,
    );
    expect(rows).toEqual([{ id: first.rows[0].report_id, reporter_id: OTHER, review_id: reviewId }]);
  });

  it("lets staff hide a review only with a reason and writes an audit record", async () => {
    await addSession();
    const reviewId = await seedReview();
    await asActor(MODERATOR);

    await db.query(`SELECT public.moderate_session_review($1::uuid, $2::text, $3::text)`, [reviewId, "hidden", "Contains private contact details"]);
    const review = await db.query<{ status: string }>(`SELECT status FROM public.session_reviews WHERE id = $1::uuid`, [reviewId]);
    const audit = await db.query<{ action: string; resource_type: string; resource_id: string; actor_id: string }>(
      `SELECT action, resource_type, resource_id, actor_id FROM public.admin_audit_log`,
    );
    expect(review.rows[0].status).toBe("hidden");
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({ resource_type: "session_review", resource_id: reviewId, actor_id: MODERATOR });
  });

  it("rejects moderation without a reason and rejects a non-staff actor", async () => {
    await addSession();
    const reviewId = await seedReview();
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, $2::text, $3::text)`, [reviewId, "hidden", " "]),
    ).rejects.toThrow();
    await asActor(OTHER);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, $2::text, $3::text)`, [reviewId, "hidden", "No reason"]),
    ).rejects.toThrow();
  });

  it("does not allow direct client writes or execution by anon", async () => {
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.session_reviews FROM PUBLIC, anon, authenticated/i);
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.session_review_reports FROM PUBLIC, anon, authenticated/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.submit_session_review\([\s\S]*?\) FROM PUBLIC, anon/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.submit_session_review\([\s\S]*?\) TO authenticated/i);
    await addSession();
    await asActor(REVIEWER);
    await expect(
      db.query(
        `INSERT INTO public.session_reviews (session_id, reviewer_id, host_id, stars, consent_public)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 5, true)`,
        [SESSION, REVIEWER, HOST],
      ),
    ).rejects.toThrow();
    await asActor(null, "anon");
    await expect(
      db.query(`SELECT public.submit_session_review($1::uuid, 5, ARRAY[]::text[], '', false)`, [SESSION]),
    ).rejects.toThrow();
  });
});

describe("session review column privileges", () => {
  it("lets authenticated read the allowlisted columns of a visible review", async () => {
    await addSession();
    await seedReview();
    await asActor(OTHER);
    const { rows } = await db.query(
      `SELECT id, session_id, stars, tags, review_text, reviewer_kind, verified_attendance, guest_name,
              host_reply, host_replied_at, created_at, status, consent_public
         FROM public.session_reviews`,
    );
    expect(rows).toHaveLength(1);
  });

  // Phase C re-review: reviewer_id joins the private set — any member could otherwise map
  // public reviews to reviewer user ids. Server paths read it with the service role.
  it.each(["guest_email_hash", "ip_hash", "moderated_by", "moderation_reason", "reviewer_id"])(
    "refuses authenticated a direct read of the private column %s, even for staff",
    async (column) => {
      await addSession();
      await seedReview();
      await asActor(MODERATOR);
      await expect(db.query(`SELECT ${column} FROM public.session_reviews`)).rejects.toThrow(/permission denied/i);
    },
  );

  it("holds no table-wide SELECT for anon or authenticated", async () => {
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ anon: boolean; auth: boolean }>(
      `SELECT has_table_privilege('anon', 'public.session_reviews', 'SELECT') AS anon,
              has_table_privilege('authenticated', 'public.session_reviews', 'SELECT') AS auth`,
    );
    expect(rows[0]).toEqual({ anon: false, auth: false });
  });
});

describe("session review submission rules", () => {
  it("refuses the six-argument overload to authenticated, because it accepted non-attendees", async () => {
    await addSession();
    await asActor(OTHER);
    await expect(
      db.query(`SELECT public.submit_session_review($1::uuid, 5, ARRAY[]::text[], 'Hello.', true, true)`, [SESSION]),
    ).rejects.toThrow(/permission denied for function/i);
  });

  it("refuses a member review from a signed-in user with no session_participants row", async () => {
    await addSession();
    await asActor(OTHER);
    await expect(
      db.query(`SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Never joined.', true)`, [SESSION]),
    ).rejects.toThrow(/session_participant_required/);
  });

  it("stores a member review from a joined participant as pending, never visible", async () => {
    await addSession();
    await db.exec("RESET ROLE;");
    await db.query(
      `INSERT INTO public.session_participants (session_id, user_id, status, attended_at) VALUES ($1::uuid, $2::uuid, 'joined', NULL)`,
      [SESSION, OTHER],
    );
    await asActor(OTHER);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 3, ARRAY[]::text[], 'Joined, not checked in.', true) AS id`,
      [SESSION],
    );
    await db.exec("RESET ROLE;");
    const saved = await db.query<{ status: string; reviewer_kind: string; verified_attendance: boolean }>(
      `SELECT status, reviewer_kind, verified_attendance FROM public.session_reviews WHERE id = $1::uuid`,
      [rows[0].id],
    );
    expect(saved.rows[0]).toEqual({ status: "pending", reviewer_kind: "member", verified_attendance: false });
  });

  it("refuses a tag over 40 characters or a tag that carries contact details", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);
    await expect(
      db.query(`SELECT public.submit_session_review($1::uuid, 5, ARRAY[$2]::text[], 'Good.', true)`, [SESSION, "x".repeat(41)]),
    ).rejects.toThrow(/review_tag_not_allowed/);
    await expect(
      db.query(`SELECT public.submit_session_review($1::uuid, 5, ARRAY[$2]::text[], 'Good.', true)`, [SESSION, "ask@example.com"]),
    ).rejects.toThrow(/review_tag_not_allowed/);
  });

  it("accepts a tag of exactly 40 characters", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);
    await expect(
      db.query(`SELECT public.submit_session_review($1::uuid, 5, ARRAY[$2]::text[], 'Good.', true)`, [SESSION, "x".repeat(40)]),
    ).resolves.toBeDefined();
  });

  it("accepts an ordinary date in review text", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);
    await expect(submit(SESSION, 5, "Played on 22/10/2026 at 8.30pm, great court.")).resolves.toBeDefined();
  });

  it("refuses a run of nine or more digits, including when split by single spaces or dashes", async () => {
    await addSession();
    await addAttendance();
    await asActor(REVIEWER);
    for (const text of ["Call 0123456789 now", "Ring 0123 4567 89 later", "Ref 1234-5678-9 done"]) {
      await expect(submit(SESSION, 5, text)).rejects.toThrow(/review_text_not_allowed/);
    }
  });
});

describe("session review table constraints and indexes", () => {
  it("refuses a verified review row without verified attendance, even via a direct superuser insert", async () => {
    await db.exec("RESET ROLE;");
    await addSession();
    await expect(
      db.query(
        `INSERT INTO public.session_reviews (session_id, reviewer_id, host_id, stars, consent_public, reviewer_kind, verified_attendance)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 5, true, 'verified', false)`,
        [SESSION, REVIEWER, HOST],
      ),
    ).rejects.toThrow(/session_reviews_verified_requires_attendance/);
  });

  it("indexes the reviewer, host and moderator foreign keys", async () => {
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'session_reviews'`,
    );
    expect(rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        "session_reviews_reviewer_idx",
        "session_reviews_host_idx",
        "session_reviews_moderated_by_idx",
      ]),
    );
  });

  it("re-applies cleanly against a database that already holds reviews, and keeps them", async () => {
    await db.exec("RESET ROLE;");
    await addSession();
    const id = await seedReview();
    await expect(db.exec(sql)).resolves.toBeDefined();
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM public.session_reviews WHERE id = $1::uuid`, [id]);
    expect(rows).toHaveLength(1);
  });
});
