/**
 * 022 / lane RV / T141 — rating-neutral review XP through the existing award_xp authority.
 *
 * The review migration and award_xp body are real. Auth, session attendance,
 * and XP tables are minimal PGlite fixtures. Evidence is LOCAL_TESTED, not
 * LIVE_DB_PROVEN.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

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
const ONE_STAR = "22222222-2222-4222-8222-222222222222";
const FIVE_STAR = "33333333-3333-4333-8333-333333333333";
const MODERATOR = "44444444-4444-4444-8444-444444444444";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

async function submit(userId: string, stars: number) {
  await asActor(userId);
  return db.query(
    `SELECT public.submit_session_review($1::uuid, $2::integer, ARRAY[]::text[], '', false)`,
    [SESSION, stars],
  );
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
      resource_type text NOT NULL, resource_id text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
  await db.exec(extractFunction(roleSql, "has_role"));
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec("BEGIN;");
  await db.exec(reviewsSql);
  await db.exec("COMMIT;");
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
    INSERT INTO auth.users (id) VALUES ('${HOST}'), ('${ONE_STAR}'), ('${FIVE_STAR}'), ('${MODERATOR}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${HOST}', 'user'), ('${ONE_STAR}', 'user'), ('${FIVE_STAR}', 'user'), ('${MODERATOR}', 'moderator');
    INSERT INTO public.sessions (id, host_id, end_at)
      VALUES ('${SESSION}', '${HOST}', now() - interval '2 days');
    INSERT INTO public.session_participants (session_id, user_id, status, attended_at)
      VALUES
        ('${SESSION}', '${ONE_STAR}', 'attended', now() - interval '2 days'),
        ('${SESSION}', '${FIVE_STAR}', 'attended', now() - interval '2 days');
  `);
});

describe("review XP", () => {
  it("awards the same +10 through award_xp for 1-star and 5-star reviews", async () => {
    await submit(ONE_STAR, 1);
    await submit(FIVE_STAR, 5);
    await db.exec("RESET ROLE;");

    const { rows } = await db.query<{ user_id: string; amount: number; reason: string; ref_type: string; ref_id: string }>(
      `SELECT user_id, amount, reason::text AS reason, ref_type, ref_id
         FROM public.xp_events
        WHERE reason::text = 'review_submitted'
        ORDER BY user_id`,
    );

    expect(rows).toEqual([
      { user_id: ONE_STAR, amount: 10, reason: "review_submitted", ref_type: "session_review", ref_id: SESSION },
      { user_id: FIVE_STAR, amount: 10, reason: "review_submitted", ref_type: "session_review", ref_id: SESSION },
    ]);
  });

  it("awards once per session and reviewer, even if the submission is retried", async () => {
    await submit(ONE_STAR, 1);
    await expect(submit(ONE_STAR, 5)).rejects.toThrow();
    await db.exec("RESET ROLE;");

    const { rows } = await db.query<{ count: number; total: number }>(
      `SELECT count(*)::integer AS count, coalesce(sum(amount), 0)::integer AS total
         FROM public.xp_events
        WHERE user_id = $1::uuid AND reason::text = 'review_submitted' AND ref_type = 'session_review' AND ref_id = $2::uuid`,
      [ONE_STAR, SESSION],
    );
    expect(rows[0]).toEqual({ count: 1, total: 10 });
  });

  it("routes review rewards through the existing XP authority and ignores stars", () => {
    expect(reviewsSql).toContain("public.award_xp(");
    expect(reviewsSql).toContain("'review_submitted'::public.xp_reason");
    expect(reviewsSql).toContain("'session_review'");
    expect(reviewsSql).not.toMatch(/NEW\.stars/i);
  });
});
