/**
 * 022 / lane RV / T180 (FR-084) — QR-verified, unverified member, and guest
 * session reviews executed against PGlite.
 *
 * Proves:
 * - QR-verified attendee -> reviewer_kind='verified', verified_attendance=true, status='visible', awards XP, included in aggregateRating.
 * - Unverified signed-in member -> reviewer_kind='member', verified_attendance=false, no XP, excluded from aggregateRating.
 * - Guest -> reviewer_kind='guest', status='pending', guest_email_hash stored (64-hex SHA-256), plain email rejected, rate-limited per session+email_hash and per IP hash (3/hour), no XP, excluded from aggregateRating even if made visible.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { computeVerifiedAggregateRating } from "@/lib/session-reviews.functions";
import { hashGuestEmail } from "@/lib/session-review-hash.server";

const root = join(__dirname, "..", "..");
const REVIEWS_MIGRATION = "supabase/migrations/20261022097000_session_reviews.sql";
const XP_MIGRATION = "supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql";
const ROLE_MIGRATION = "supabase/migrations/20261022092000_rpc_exposure_d10.sql";
const reviewsSql = readFileSync(join(root, REVIEWS_MIGRATION), "utf8");
const xpSql = readFileSync(join(root, XP_MIGRATION), "utf8");
const roleSql = readFileSync(join(root, ROLE_MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const match = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!match) throw new Error(`function ${name} not found`);
  return match[0];
}

const HOST = "11111111-1111-4111-8111-111111111111";
const VERIFIED_USER = "22222222-2222-4222-8222-222222222222";
const MEMBER_USER = "33333333-3333-4333-8333-333333333333";
const MODERATOR = "44444444-4444-4444-8444-444444444444";
const SESSION_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SESSION_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const SESSION_4 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

function sha256(val: string): string {
  return createHash("sha256").update(val.trim().toLowerCase(), "utf8").digest("hex");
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
    CREATE TABLE public.xp_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, amount integer NOT NULL CHECK (amount <> 0),
      reason public.xp_reason NOT NULL, ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX xp_events_dedupe_idx ON public.xp_events (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL;
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, action text NOT NULL,
      resource_type text NOT NULL, resource_id text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.exec(extractFunction(roleSql, "has_role"));
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec(reviewsSql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`
    DELETE FROM public.xp_events;
    DELETE FROM public.admin_audit_log;
    DELETE FROM public.session_review_reports;
    DELETE FROM public.session_reviews;
    DELETE FROM public.session_participants;
    DELETE FROM public.sessions;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users (id) VALUES ('${HOST}'), ('${VERIFIED_USER}'), ('${MEMBER_USER}'), ('${MODERATOR}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${HOST}', 'user'),
      ('${VERIFIED_USER}', 'user'),
      ('${MEMBER_USER}', 'user'),
      ('${MODERATOR}', 'moderator');
    INSERT INTO public.sessions (id, host_id, end_at) VALUES
      ('${SESSION_1}', '${HOST}', now() - interval '1 day'),
      ('${SESSION_2}', '${HOST}', now() - interval '1 day'),
      ('${SESSION_3}', '${HOST}', now() - interval '1 day'),
      ('${SESSION_4}', '${HOST}', now() - interval '1 day');
    INSERT INTO public.session_participants (session_id, user_id, status, attended_at) VALUES
      ('${SESSION_1}', '${VERIFIED_USER}', 'attended', now() - interval '1 day'),
      ('${SESSION_1}', '${MEMBER_USER}', 'joined', NULL);
  `);
});

describe("T180 (FR-084) — QR-verified, unverified member, and guest session reviews", () => {
  it("stamps verified_attendance=true and reviewer_kind='verified' for QR-checked-in players and awards XP", async () => {
    await asActor(VERIFIED_USER);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_session_review($1::uuid, 5, ARRAY['great']::text[], 'Great session.', true) AS id`,
      [SESSION_1],
    );
    await db.exec("RESET ROLE;");
    const saved = await db.query<{
      reviewer_kind: string;
      verified_attendance: boolean;
      status: string;
    }>(
      `SELECT reviewer_kind, verified_attendance, status FROM public.session_reviews WHERE id = $1::uuid`,
      [rows[0].id],
    );
    expect(saved.rows[0]).toEqual({
      reviewer_kind: "verified",
      verified_attendance: true,
      status: "visible",
    });

    const xp = await db.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM public.xp_events WHERE user_id = $1::uuid`,
      [VERIFIED_USER],
    );
    expect(xp.rows[0].count).toBe(1);
  });

  it("allows an unverified signed-in member to submit with verified_attendance=false and reviewer_kind='member' without awarding XP", async () => {
    await asActor(MEMBER_USER);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_member_session_review($1::uuid, 2, ARRAY['fair']::text[], 'Joined the session.', true) AS id`,
      [SESSION_1],
    );
    await db.exec("RESET ROLE;");
    const saved = await db.query<{
      reviewer_id: string;
      reviewer_kind: string;
      verified_attendance: boolean;
      status: string;
    }>(
      `SELECT reviewer_id, reviewer_kind, verified_attendance, status FROM public.session_reviews WHERE id = $1::uuid`,
      [rows[0].id],
    );
    expect(saved.rows[0]).toEqual({
      reviewer_id: MEMBER_USER,
      reviewer_kind: "member",
      verified_attendance: false,
      // Was "visible". An unverified member review now waits for staff: 'pending'.
      status: "pending",
    });

    const xp = await db.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM public.xp_events WHERE user_id = $1::uuid`,
      [MEMBER_USER],
    );
    expect(xp.rows[0].count).toBe(0);
  });

  it("stores guest reviews as status='pending', reviewer_kind='guest', verified_attendance=false with SHA-256 guest_email_hash and rejects plain-text email", async () => {
    await asActor(null, "service_role");
    const emailHash = hashGuestEmail("Guest.Player@Example.com ");

    // Plain-text email is rejected by the RPC
    await expect(
      db.query(
        `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY['friendly']::text[], 'Nice game.', true, 'Tariq', 'guest.player@example.com', NULL)`,
        [SESSION_1],
      ),
    ).rejects.toThrow(/invalid_guest_email_hash/i);

    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY['friendly']::text[], 'Nice game.', true, 'Tariq', $2::text, $3::text) AS id`,
      [SESSION_1, emailHash, sha256("203.0.113.10")],
    );

    await db.exec("RESET ROLE;");
    const saved = await db.query<{
      reviewer_id: string | null;
      reviewer_kind: string;
      verified_attendance: boolean;
      status: string;
      guest_name: string;
      guest_email_hash: string;
    }>(
      `SELECT reviewer_id, reviewer_kind, verified_attendance, status, guest_name, guest_email_hash
         FROM public.session_reviews
        WHERE id = $1::uuid`,
      [rows[0].id],
    );
    expect(saved.rows[0]).toEqual({
      reviewer_id: null,
      reviewer_kind: "guest",
      verified_attendance: false,
      status: "pending",
      guest_name: "Tariq",
      guest_email_hash: emailHash,
    });
    expect(saved.rows[0].guest_email_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rate-limits guest reviews per (session_id, guest_email_hash) and per ip_hash (max 3 per hour)", async () => {
    await asActor(null, "service_role");
    const ipHash = sha256("198.51.100.42");
    const email1 = sha256("guest1@example.com");

    await db.query(
      `SELECT public.submit_guest_session_review($1::uuid, 5, ARRAY[]::text[], 'One', true, 'Guest 1', $2::text, $3::text)`,
      [SESSION_1, email1, ipHash],
    );

    // Duplicate session + email hash is rejected
    await expect(
      db.query(
        `SELECT public.submit_guest_session_review($1::uuid, 5, ARRAY[]::text[], 'Duplicate', true, 'Guest 1', $2::text, $3::text)`,
        [SESSION_1, email1, sha256("198.51.100.99")],
      ),
    ).rejects.toThrow(/guest_review_rate_limited/i);

    // 2nd and 3rd from same IP succeed on other sessions, 4th within the hour is rate-limited
    await db.query(
      `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY[]::text[], 'Two', true, 'Guest 2', $2::text, $3::text)`,
      [SESSION_2, sha256("guest2@example.com"), ipHash],
    );
    await db.query(
      `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY[]::text[], 'Three', true, 'Guest 3', $2::text, $3::text)`,
      [SESSION_3, sha256("guest3@example.com"), ipHash],
    );
    await expect(
      db.query(
        `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY[]::text[], 'Four', true, 'Guest 4', $2::text, $3::text)`,
        [SESSION_4, sha256("guest4@example.com"), ipHash],
      ),
    ).rejects.toThrow(/guest_review_rate_limited/i);
  });

  it("excludes guest and unverified member reviews from aggregateRating even when visible", async () => {
    await asActor(VERIFIED_USER);
    await db.query(
      `SELECT public.submit_session_review($1::uuid, 5, ARRAY[]::text[], 'Verified 5 stars', true)`,
      [SESSION_1],
    );

    await asActor(MEMBER_USER);
    await db.query(
      `SELECT public.submit_member_session_review($1::uuid, 1, ARRAY[]::text[], 'Unverified member 1 star', true)`,
      [SESSION_1],
    );

    await asActor(null, "service_role");
    const { rows: guestRows } = await db.query<{ id: string }>(
      `SELECT public.submit_guest_session_review($1::uuid, 1, ARRAY[]::text[], 'Guest 1 star', true, 'Guest', $2::text, $3::text) AS id`,
      [SESSION_1, sha256("guest@example.com"), sha256("192.0.2.77")],
    );

    // Even if a moderator approves/restores the guest review to 'visible', it STILL must not count in aggregateRating
    await asActor(MODERATOR);
    await db.query(
      `SELECT public.moderate_session_review($1::uuid, 'restore', 'Approved guest feedback after review')`,
      [guestRows[0].id],
    );

    // The aggregate is service_role-only (no client calls it); read it as the owner.
    await db.exec("RESET ROLE;");
    const { rows: aggRows } = await db.query<{ review_count: number; avg_stars: string }>(
      `SELECT review_count, avg_stars::text FROM public.get_session_review_aggregate($1::uuid)`,
      [SESSION_1],
    );
    expect(aggRows[0].review_count).toBe(1);
    expect(Number(aggRows[0].avg_stars)).toBe(5);

    await db.exec("RESET ROLE;");
    const { rows: allVisible } = await db.query<{
      stars: number;
      status: string;
      consent_public: boolean;
      verified_attendance: boolean;
      reviewer_kind: string;
    }>(
      `SELECT stars, status, consent_public, verified_attendance, reviewer_kind
         FROM public.session_reviews
        WHERE session_id = $1::uuid AND status = 'visible'`,
      [SESSION_1],
    );
    // Two visible rows: the verified 5-star review and the restored guest row.
    // The unverified member review is 'pending' now, so it is not visible.
    expect(allVisible).toHaveLength(2);
    expect(computeVerifiedAggregateRating(allVisible)).toEqual({
      reviewCount: 1,
      ratingValue: 5,
    });
  });
});

describe("Phase C hardening — guest and member submission gates", () => {
  it("refuses anon and authenticated any direct call to the guest submission RPC (service_role only)", async () => {
    for (const role of ["anon", "authenticated"]) {
      await asActor(null, role);
      await expect(
        db.query(
          `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY[]::text[], 'Hi.', true, 'Guest', $2::text, $3::text)`,
          [SESSION_1, sha256("probe@example.com"), sha256("192.0.2.1")],
        ),
      ).rejects.toThrow(/permission denied for function/i);
    }
  });

  it.each([null, "not-a-hash", "203.0.113.5"])(
    "refuses a guest review whose IP hash is %s, because the per-IP limit would be void",
    async (ipHash) => {
      await asActor(null, "service_role");
      await expect(
        db.query(
          `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY[]::text[], 'No ip.', true, 'Guest', $2::text, $3::text)`,
          [SESSION_1, sha256("noip@example.com"), ipHash],
        ),
      ).rejects.toThrow(/invalid_guest_ip_hash/);
    },
  );

  it("refuses a guest tag over 40 characters", async () => {
    await asActor(null, "service_role");
    await expect(
      db.query(
        `SELECT public.submit_guest_session_review($1::uuid, 4, ARRAY[$4]::text[], 'Long tag.', true, 'Guest', $2::text, $3::text)`,
        [SESSION_1, sha256("longtag@example.com"), sha256("192.0.2.9"), "y".repeat(41)],
      ),
    ).rejects.toThrow(/review_tag_not_allowed/);
  });

  it("refuses a member review from a signed-in user with no session_participants row", async () => {
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.submit_member_session_review($1::uuid, 4, ARRAY[]::text[], 'Never joined.', true)`, [SESSION_1]),
    ).rejects.toThrow(/session_participant_required/);
  });
});
