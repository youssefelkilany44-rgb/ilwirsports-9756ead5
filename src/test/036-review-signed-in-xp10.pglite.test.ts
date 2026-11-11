import { beforeAll, beforeEach, describe, expect, it, afterAll } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022097000_session_reviews.sql";
const migrationPath = join(root, MIGRATION);
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";
const roleSql = readFileSync(
  join(root, "supabase/migrations/20261022092000_rpc_exposure_d10.sql"),
  "utf8",
);
const xpSql = readFileSync(
  join(root, "supabase/migrations/20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql"),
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
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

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
) {
  await db.query(
    `INSERT INTO public.sessions (id, host_id, end_at) VALUES ($1::uuid, $2::uuid, $3::timestamptz)`,
    [id, hostId, endAt],
  );
}

async function addAttendance(
  sessionId = SESSION,
  userId = REVIEWER,
  attendedAt: string | null = new Date().toISOString(),
) {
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
  await db.exec(`INSERT INTO auth.users(id) VALUES ('${HOST}'), ('${REVIEWER}');`);
  await db.exec(
    `ALTER TABLE public.sessions ADD COLUMN status text DEFAULT 'live'; ALTER TABLE public.sessions ADD COLUMN visibility text DEFAULT 'public'; CREATE FUNCTION public.can_view_session(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;`,
  );
  await db.exec(
    readFileSync(
      join(root, "supabase/migrations/20261111173000_spec036_signed_in_review_xp10.sql"),
      "utf8",
    ).split("CREATE OR REPLACE FUNCTION public.claim_guest_session_review")[0],
  );
});

beforeEach(async () => {
  await db.exec(
    "RESET ROLE; DELETE FROM public.xp_events; DELETE FROM public.session_reviews; DELETE FROM public.session_participants; DELETE FROM public.sessions;",
  );
  await addSession();
  await asActor(REVIEWER);
});
afterAll(async () => {
  await db.close();
});
const member = () =>
  db.query(
    `SELECT public.submit_member_session_review('${SESSION}', 4, ARRAY['fair'], 'Good session.', true)`,
  );
describe("Spec036 A63 production-slice signed-in review XP10 and hard-stop", () => {
  it("nonparticipant submits pending unverified feedback for exactly 10 XP, no attendance", async () => {
    await member();
    await db.exec("RESET ROLE");
    const r = await db.query<Record<string, unknown>>(
      "SELECT reviewer_kind,verified_attendance,status FROM public.session_reviews",
    );
    expect(r.rows[0]).toMatchObject({
      reviewer_kind: "member",
      verified_attendance: false,
      status: "pending",
    });
    const xp = await db.query<Record<string, unknown>>(
      "SELECT amount,reason FROM public.xp_events",
    );
    expect(xp.rows).toEqual([{ amount: 10, reason: "review_submitted" }]);
    expect(
      (
        await db.query<Record<string, unknown>>(
          "SELECT count(*)::int n FROM public.session_participants",
        )
      ).rows[0].n,
    ).toBe(0);
  });
  it("joined without QR earns review XP only", async () => {
    await db.exec("RESET ROLE");
    await db.exec(
      `INSERT INTO public.session_participants VALUES ('${SESSION}','${REVIEWER}','joined',NULL)`,
    );
    await asActor(REVIEWER);
    await member();
    await db.exec("RESET ROLE");
    expect(
      (await db.query<Record<string, unknown>>("SELECT sum(amount)::int n FROM public.xp_events"))
        .rows[0].n,
    ).toBe(10);
    expect(
      (
        await db.query<Record<string, unknown>>(
          "SELECT status,attended_at FROM public.session_participants",
        )
      ).rows[0],
    ).toEqual({ status: "joined", attended_at: null });
  });
  it("QR attendance remains verified with a separate 10 XP review event", async () => {
    await db.exec("RESET ROLE");
    await addAttendance();
    await asActor(REVIEWER);
    await submit();
    await db.exec("RESET ROLE");
    expect(
      (
        await db.query<Record<string, unknown>>(
          "SELECT verified_attendance FROM public.session_reviews",
        )
      ).rows[0].verified_attendance,
    ).toBe(true);
    expect(
      (await db.query<Record<string, unknown>>("SELECT amount,reason FROM public.xp_events")).rows,
    ).toEqual([{ amount: 10, reason: "review_submitted" }]);
  });
  it("disallows duplicate submissions and keeps exactly one reward", async () => {
    await member();
    await expect(member()).rejects.toThrow("already_reviewed");
    await db.exec("RESET ROLE");
    expect(
      (await db.query<Record<string, unknown>>("SELECT count(*)::int n FROM public.xp_events"))
        .rows[0].n,
    ).toBe(1);
  });
  it("rejects self review", async () => {
    await asActor(HOST);
    await expect(member()).rejects.toThrow("host_cannot");
  });
  it.each(["cancelled", "future", "expired", "private"])("rejects %s sessions", async (rule) => {
    await db.exec("RESET ROLE");
    if (rule === "cancelled") await db.exec(`UPDATE sessions SET status='cancelled'`);
    if (rule === "future") await db.exec(`UPDATE sessions SET end_at=now()+interval '1 hour'`);
    if (rule === "expired") await db.exec(`UPDATE sessions SET end_at=now()-interval '15 days'`);
    if (rule === "private") await db.exec(`UPDATE sessions SET visibility='private'`);
    await asActor(REVIEWER);
    await expect(member()).rejects.toThrow();
  });
  it("unowned guest never receives review XP", async () => {
    await db.exec("RESET ROLE");
    await db.exec(
      `INSERT INTO session_reviews(session_id,host_id,stars,reviewer_kind,verified_attendance,status,guest_name,guest_email_hash) VALUES ('${SESSION}','${HOST}',4,'guest',false,'pending','Test guest',repeat('a',64))`,
    );
    expect(
      (await db.query<Record<string, unknown>>("SELECT count(*)::int n FROM xp_events")).rows[0].n,
    ).toBe(0);
  });
  it("review approval cannot create attendance XP", async () => {
    await member();
    await db.exec("RESET ROLE");
    await db.exec(`UPDATE session_reviews SET status='visible'`);
    const id = (await db.query<Record<string, unknown>>("SELECT id FROM session_reviews")).rows[0]
      .id;
    expect(
      (await db.query<Record<string, unknown>>("SELECT apply_review_attendance($1) result", [id]))
        .rows[0].result,
    ).toMatchObject({ claimed: false, xp_granted: false });
    expect(
      (await db.query<Record<string, unknown>>("SELECT sum(amount)::int n FROM xp_events")).rows[0]
        .n,
    ).toBe(10);
  });
  it("reward trigger replay stays idempotent through existing ledger unique index", async () => {
    await member();
    await db.exec("RESET ROLE");
    await db.exec("UPDATE session_reviews SET reviewer_id=reviewer_id");
    expect(
      (
        await db.query<Record<string, unknown>>(
          "SELECT count(*)::int n,sum(amount)::int amount FROM xp_events",
        )
      ).rows[0],
    ).toEqual({ n: 1, amount: 10 });
  });
});
