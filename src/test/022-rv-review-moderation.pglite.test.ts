/**
 * 022 / lane RV / T185 (FR-089) — Inline and admin-surface review & comment
 * moderation executed against PGlite.
 *
 * Proves:
 * - Player refused (`staff_only`).
 * - Reason < 8 chars refused (`moderation_reason_too_short`).
 * - Moderator can `hide` and `restore`, cannot `soft_delete` or `purge` (`admin_only`).
 * - Admin can `soft_delete` (status='deleted', deleted_at set) and `restore` within 30 days.
 * - Restore after 30 days is refused (`restore_window_expired`).
 * - Hard `purge` without prior `soft_delete` is refused (`soft_delete_required_before_purge`).
 * - Hard `purge` after `soft_delete` deletes the row.
 * - Hiding or soft-deleting a verified review updates the session aggregate immediately in the same transaction.
 * - Every moderation action writes one `admin_audit_log` row.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const REVIEWS_MIGRATION = "supabase/migrations/20261022097000_session_reviews.sql";
const COMMENTS_MIGRATION = "supabase/migrations/20261022098000_article_comments_reactions.sql";
const XP_MIGRATION = "supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql";
const ROLE_MIGRATION = "supabase/migrations/20261022092000_rpc_exposure_d10.sql";

const reviewsSql = readFileSync(join(root, REVIEWS_MIGRATION), "utf8");
const commentsSql = readFileSync(join(root, COMMENTS_MIGRATION), "utf8");
const xpSql = readFileSync(join(root, XP_MIGRATION), "utf8");
const roleSql = readFileSync(join(root, ROLE_MIGRATION), "utf8");

function extractFunction(source: string, name: string): string {
  const match = source.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`));
  if (!match) throw new Error(`function ${name} not found`);
  return match[0];
}

const HOST = "11111111-1111-4111-8111-111111111111";
const PLAYER_1 = "22222222-2222-4222-8222-222222222222";
const PLAYER_2 = "33333333-3333-4333-8333-333333333333";
const MODERATOR = "44444444-4444-4444-8444-444444444444";
const ADMIN = "55555555-5555-4555-8555-555555555555";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ARTICLE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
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
    CREATE TABLE public.articles (
      id uuid PRIMARY KEY, slug text NOT NULL UNIQUE, title text NOT NULL,
      status text NOT NULL, published_at timestamptz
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
    GRANT SELECT ON public.articles TO anon, authenticated;
    GRANT SELECT ON public.admin_audit_log TO authenticated;
  `);
  await db.exec(extractFunction(roleSql, "has_role"));
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec(reviewsSql);
  await db.exec(commentsSql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`
    DELETE FROM public.xp_events;
    DELETE FROM public.admin_audit_log;
    DELETE FROM public.article_comment_reports;
    DELETE FROM public.article_reactions;
    DELETE FROM public.article_comments;
    DELETE FROM public.article_comment_rate_limits;
    DELETE FROM public.session_review_reports;
    DELETE FROM public.session_reviews;
    DELETE FROM public.session_participants;
    DELETE FROM public.sessions;
    DELETE FROM public.articles;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users (id) VALUES
      ('${HOST}'), ('${PLAYER_1}'), ('${PLAYER_2}'), ('${MODERATOR}'), ('${ADMIN}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${HOST}', 'user'),
      ('${PLAYER_1}', 'user'),
      ('${PLAYER_2}', 'user'),
      ('${MODERATOR}', 'moderator'),
      ('${ADMIN}', 'admin');
    INSERT INTO public.sessions (id, host_id, end_at) VALUES
      ('${SESSION}', '${HOST}', now() - interval '1 day');
    INSERT INTO public.session_participants (session_id, user_id, status, attended_at) VALUES
      ('${SESSION}', '${PLAYER_1}', 'attended', now() - interval '1 day'),
      ('${SESSION}', '${PLAYER_2}', 'attended', now() - interval '1 day');
    INSERT INTO public.articles (id, slug, title, status, published_at) VALUES
      ('${ARTICLE}', 'cairo-football', 'Cairo Football', 'published', now());
  `);
});

describe("T185 (FR-089) — Review & comment moderation RBAC, 30d recovery, aggregate update, and audit log", () => {
  it("refuses non-staff players and refuses moderation reasons shorter than 8 characters", async () => {
    await asActor(PLAYER_1);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_session_review($1::uuid, 5, ARRAY[]::text[], 'Great session.', true) AS id`,
      [SESSION],
    );
    const reviewId = rows[0].id;

    await asActor(PLAYER_2);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, 'hide', 'Player trying to hide')`, [
        reviewId,
      ]),
    ).rejects.toThrow(/staff_only/i);

    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, 'hide', 'short')`, [reviewId]),
    ).rejects.toThrow(/moderation_reason_too_short/i);
  });

  it("allows moderator to hide and restore, updates aggregate immediately, and refuses moderator soft_delete or purge with admin_only", async () => {
    await asActor(PLAYER_1);
    const { rows: r1 } = await db.query<{ id: string }>(
      `SELECT public.submit_session_review($1::uuid, 5, ARRAY[]::text[], 'Five stars.', true) AS id`,
      [SESSION],
    );
    await asActor(PLAYER_2);
    const { rows: r2 } = await db.query<{ id: string }>(
      `SELECT public.submit_session_review($1::uuid, 3, ARRAY[]::text[], 'Three stars.', true) AS id`,
      [SESSION],
    );

    // Moderator hides the 3-star review -> aggregate immediately becomes count=1, avg=5
    await asActor(MODERATOR);
    const hideRes = await db.query<{ res: { review_count: number; avg_stars: number; status_after: string } }>(
      `SELECT public.moderate_session_review($1::uuid, 'hide', 'Off-topic remark in review') AS res`,
      [r2[0].id],
    );
    expect(hideRes.rows[0].res).toMatchObject({
      status_after: "hidden",
      review_count: 1,
      avg_stars: 5,
    });

    // Moderator cannot soft_delete or purge
    await expect(
      db.query(
        `SELECT public.moderate_session_review($1::uuid, 'soft_delete', 'Moderator attempting delete')`,
        [r2[0].id],
      ),
    ).rejects.toThrow(/admin_only/i);

    await expect(
      db.query(
        `SELECT public.moderate_session_review($1::uuid, 'purge', 'Moderator attempting purge')`,
        [r2[0].id],
      ),
    ).rejects.toThrow(/admin_only/i);

    // Moderator restores the 3-star review -> aggregate returns to count=2, avg=4
    const restoreRes = await db.query<{ res: { review_count: number; avg_stars: number; status_after: string } }>(
      `SELECT public.moderate_session_review($1::uuid, 'restore', 'Restored after author appeal') AS res`,
      [r2[0].id],
    );
    expect(restoreRes.rows[0].res).toMatchObject({
      status_after: "visible",
      review_count: 2,
      avg_stars: 4,
    });
    expect(r1[0].id).toBeTruthy();
  });

  it("enforces admin-only soft_delete, 30-day recovery window, prior soft_delete before hard purge, and writes admin_audit_log rows", async () => {
    await asActor(PLAYER_1);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_session_review($1::uuid, 4, ARRAY[]::text[], 'Solid session.', true) AS id`,
      [SESSION],
    );
    const reviewId = rows[0].id;

    await asActor(ADMIN);
    // Hard purge without prior soft_delete is refused
    await expect(
      db.query(
        `SELECT public.moderate_session_review($1::uuid, 'purge', 'Attempt direct purge without soft delete')`,
        [reviewId],
      ),
    ).rejects.toThrow(/soft_delete_required_before_purge/i);

    // Soft-delete succeeds for admin and updates aggregate to 0
    const softDel = await db.query<{ res: { review_count: number; status_after: string } }>(
      `SELECT public.moderate_session_review($1::uuid, 'soft_delete', 'Duplicate spam review removed') AS res`,
      [reviewId],
    );
    expect(softDel.rows[0].res).toMatchObject({
      status_after: "deleted",
      review_count: 0,
    });

    // Within 30 days, restore works
    const restored = await db.query<{ res: { review_count: number; status_after: string } }>(
      `SELECT public.moderate_session_review($1::uuid, 'restore', 'Restored within 30 day window') AS res`,
      [reviewId],
    );
    expect(restored.rows[0].res).toMatchObject({
      status_after: "visible",
      review_count: 1,
    });

    // Soft-delete again, then backdate deleted_at beyond 30 days -> restore refused
    await db.query(
      `SELECT public.moderate_session_review($1::uuid, 'soft_delete', 'Soft deleting a second time')`,
      [reviewId],
    );
    await db.exec("RESET ROLE;");
    await db.query(
      `UPDATE public.session_reviews SET deleted_at = now() - interval '31 days' WHERE id = $1::uuid`,
      [reviewId],
    );

    await asActor(ADMIN);
    await expect(
      db.query(
        `SELECT public.moderate_session_review($1::uuid, 'restore', 'Trying to restore after 31 days')`,
        [reviewId],
      ),
    ).rejects.toThrow(/restore_window_expired/i);

    // Hard purge after soft_delete removes the row
    await db.query(
      `SELECT public.moderate_session_review($1::uuid, 'purge', 'Permanent purge after 30 days')`,
      [reviewId],
    );

    await db.exec("RESET ROLE;");
    const remaining = await db.query(`SELECT id FROM public.session_reviews WHERE id = $1::uuid`, [
      reviewId,
    ]);
    expect(remaining.rows).toHaveLength(0);

    const audits = await db.query<{ action: string; metadata: { action: string; status_after: string } }>(
      `SELECT action, metadata FROM public.admin_audit_log WHERE resource_id = $1 ORDER BY created_at ASC`,
      [reviewId],
    );
    expect(audits.rows.map((a) => a.metadata.action)).toEqual([
      "soft_delete",
      "restore",
      "soft_delete",
      "purge",
    ]);
  });

  it("applies the same moderation rules (hide, restore, admin-only soft_delete & purge) to article comments", async () => {
    await asActor(PLAYER_1);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_article_comment($1::uuid, 'Great guide for Cairo pitches.') AS id`,
      [ARTICLE],
    );
    const commentId = rows[0].id;

    await asActor(MODERATOR);
    await expect(
      db.query(
        `SELECT public.moderate_article_comment($1::uuid, 'soft_delete', 'Moderator cannot delete comment')`,
        [commentId],
      ),
    ).rejects.toThrow(/admin_only/i);

    await db.query(
      `SELECT public.moderate_article_comment($1::uuid, 'hide', 'Temporarily hidden for review')`,
      [commentId],
    );

    await asActor(ADMIN);
    await db.query(
      `SELECT public.moderate_article_comment($1::uuid, 'soft_delete', 'Admin soft deleting comment')`,
      [commentId],
    );
    await db.query(
      `SELECT public.moderate_article_comment($1::uuid, 'purge', 'Admin hard purging deleted comment')`,
      [commentId],
    );

    await db.exec("RESET ROLE;");
    const check = await db.query(`SELECT id FROM public.article_comments WHERE id = $1::uuid`, [
      commentId,
    ]);
    expect(check.rows).toHaveLength(0);
  });
});

describe("Phase C hardening — status normalisation and the soft-delete restore gate", () => {
  async function submitReview(actor: string): Promise<string> {
    await asActor(actor);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_session_review($1::uuid, 4, ARRAY[]::text[], 'Good session.', true) AS id`,
      [SESSION],
    );
    return rows[0].id;
  }

  it("applies the 8-character reason rule to the alias 'hidden' (normalised to hide)", async () => {
    const reviewId = await submitReview(PLAYER_1);
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, 'hidden', 'short')`, [reviewId]),
    ).rejects.toThrow(/moderation_reason_too_short/);
  });

  it("applies the 8-character reason rule to the alias 'visible' (normalised to restore)", async () => {
    const reviewId = await submitReview(PLAYER_1);
    await asActor(MODERATOR);
    await db.query(`SELECT public.moderate_session_review($1::uuid, 'hide', 'Off-topic remark')`, [reviewId]);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, 'visible', 'short')`, [reviewId]),
    ).rejects.toThrow(/moderation_reason_too_short/);
  });

  it("refuses a NULL moderation status outright", async () => {
    const reviewId = await submitReview(PLAYER_1);
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, NULL::text, 'A long enough reason')`, [reviewId]),
    ).rejects.toThrow(/invalid_review_status/);
  });

  it("refuses a moderator a restore of a soft-deleted review, by either spelling (admin only)", async () => {
    const reviewId = await submitReview(PLAYER_1);
    await asActor(ADMIN);
    await db.query(`SELECT public.moderate_session_review($1::uuid, 'soft_delete', 'Duplicate spam review')`, [reviewId]);
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, 'restore', 'Moderator restoring deleted review')`, [reviewId]),
    ).rejects.toThrow(/admin_only/i);
    await expect(
      db.query(`SELECT public.moderate_session_review($1::uuid, 'visible', 'Moderator restoring via alias')`, [reviewId]),
    ).rejects.toThrow(/admin_only/i);
  });

  it("applies the same normalisation and soft-delete restore gate to article comments", async () => {
    await asActor(PLAYER_1);
    const { rows } = await db.query<{ id: string }>(
      `SELECT public.submit_article_comment($1::uuid, 'A useful comment.') AS id`,
      [ARTICLE],
    );
    const commentId = rows[0].id;
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_article_comment($1::uuid, 'hidden', 'short')`, [commentId]),
    ).rejects.toThrow(/moderation_reason_too_short/);
    await expect(
      db.query(`SELECT public.moderate_article_comment($1::uuid, NULL::text, 'A long enough reason')`, [commentId]),
    ).rejects.toThrow(/invalid_comment_status/);
    await asActor(ADMIN);
    await db.query(`SELECT public.moderate_article_comment($1::uuid, 'soft_delete', 'Admin removes the comment')`, [commentId]);
    await asActor(MODERATOR);
    await expect(
      db.query(`SELECT public.moderate_article_comment($1::uuid, 'visible', 'Moderator restoring via alias')`, [commentId]),
    ).rejects.toThrow(/admin_only/i);
  });
});
