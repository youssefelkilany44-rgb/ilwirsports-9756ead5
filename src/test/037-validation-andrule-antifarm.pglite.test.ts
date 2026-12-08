/**
 * Validation OR-rule v2 (owner directive 8 Dec 2026) + XP anti-farm decay/cap.
 * Runs the real migrations against PGlite with stub tables:
 *   20261208180000_validated_sessions_and_rule_v2.sql
 *   20261208181000_xp_antifarm_decay_cap_v1.sql
 *   20261208182000_review_submitted_xp_stop_v1.sql
 * LOCAL_TESTED evidence, not LIVE_DB_PROVEN.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const mig = (n: string) => readFileSync(join(root, "supabase/migrations", n), "utf8");
const validationSql = mig("20261208180000_validated_sessions_and_rule_v2.sql");
const antifarmSql = mig("20261208181000_xp_antifarm_decay_cap_v1.sql");
const reviewStopSql = mig("20261208182000_review_submitted_xp_stop_v1.sql");
const hostXpSql = mig("20261208183000_host_xp_recurring_instances_v1.sql");
const xpSql = mig("20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql");

function extractFunction(source: string, name: string): string {
  const m = source.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\b[\\s\\S]*?\\$\\$;`),
  );
  if (!m) throw new Error(`function ${name} not found`);
  return m[0];
}

const HOST = "11111111-1111-4111-8111-111111111111";
const P1 = "22222222-2222-4222-8222-222222222222";
const P2 = "33333333-3333-4333-8333-333333333333";
const S1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const S2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const S3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const S4 = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const S5 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

let db: PGlite;

async function addSession(
  id: string,
  opts: { host?: string; status?: string; visibility?: string; title?: string; minutes?: number } = {},
) {
  const end = new Date(Date.now() - 3600000);
  const start = new Date(end.getTime() - (opts.minutes ?? 60) * 60000);
  await db.query(
    `INSERT INTO public.sessions (id, host_id, status, visibility, title, start_at, end_at)
     VALUES ($1::uuid, $2::uuid, $3::public.session_status, $4, $5, $6::timestamptz, $7::timestamptz)`,
    [id, opts.host ?? HOST, opts.status ?? "scheduled", opts.visibility ?? "public", opts.title ?? "Friday Futsal", start.toISOString(), end.toISOString()],
  );
}
async function addParticipant(sessionId: string, userId: string, attended: boolean) {
  await db.query(
    `INSERT INTO public.session_participants (session_id, user_id, status, attended_at)
     VALUES ($1::uuid, $2::uuid, $3, $4::timestamptz)`,
    [sessionId, userId, attended ? "attended" : "joined", attended ? new Date().toISOString() : null],
  );
}
async function addReview(sessionId: string, reviewerId: string, kind = "member", status = "visible") {
  await db.query(
    `INSERT INTO public.session_reviews (id, session_id, reviewer_id, reviewer_kind, status)
     VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3, $4)`,
    [sessionId, reviewerId, kind, status],
  );
}
async function validatedCount(): Promise<number> {
  const { rows } = await db.query<{ n: string }>(
    `SELECT public.count_validated_public_sessions('QA TEST') AS n`,
  );
  return Number(rows[0].n);
}
async function attendedXp(sessionId: string, userId: string): Promise<number> {
  const { rows } = await db.query<{ net: number }>(
    `SELECT COALESCE(SUM(amount), 0)::int AS net FROM public.xp_events
      WHERE user_id = $1::uuid AND reason = 'session_attended' AND ref_id = $2::uuid`,
    [userId, sessionId],
  );
  return rows[0].net;
}
async function anomalyKinds(userId: string): Promise<string[]> {
  const { rows } = await db.query<{ kind: string }>(
    `SELECT kind FROM public.attendance_anomaly_log WHERE user_id = $1::uuid ORDER BY id`,
    [userId],
  );
  return rows.map((r) => r.kind);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE TYPE public.xp_reason AS ENUM ('session_joined','session_attended','session_hosted','mvp','prayer','streak_bonus','manual','review_submitted','review_attendance','boost_bonus');
    CREATE TYPE public.session_status AS ENUM ('scheduled','live','completed','cancelled');
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, status public.session_status NOT NULL DEFAULT 'scheduled',
      visibility text NOT NULL DEFAULT 'public', title text NOT NULL DEFAULT '',
      start_at timestamptz, end_at timestamptz, parent_session_id uuid, fee_cents integer NOT NULL DEFAULT 0
    );
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL,
      attended_at timestamptz, PRIMARY KEY (session_id, user_id)
    );
    CREATE TABLE public.session_reviews (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
      reviewer_id uuid, host_id uuid, reviewer_kind text NOT NULL DEFAULT 'member',
      status text NOT NULL DEFAULT 'visible', deleted_at timestamptz
    );
    CREATE TABLE public.xp_events (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
      amount integer NOT NULL CHECK (amount <> 0), reason public.xp_reason NOT NULL,
      ref_type text, ref_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX xp_events_dedupe_idx ON public.xp_events (user_id, reason, ref_type, ref_id) WHERE ref_id IS NOT NULL;
  `);
  await db.exec(extractFunction(xpSql, "award_xp"));
  await db.exec(validationSql);
  await db.exec(antifarmSql);
  await db.exec(reviewStopSql);
  await db.exec(hostXpSql);
  await db.exec(`
    CREATE TRIGGER trg_xp_on_session_hosted_first_join AFTER INSERT ON public.session_participants
    FOR EACH ROW EXECUTE FUNCTION public.xp_on_session_hosted_first_join();
  `);
  await db.exec(`
    CREATE TRIGGER trg_xp_participant AFTER INSERT OR UPDATE ON public.session_participants
    FOR EACH ROW EXECUTE FUNCTION public.xp_on_participant_change();
  `);
});

describe("count_validated_public_sessions v2 (OR of three legs)", () => {
  it("leg (a): non-host check-in alone validates", async () => {
    await addSession(S1);
    await addParticipant(S1, P1, true);
    expect(await validatedCount()).toBe(1);
  });
  it("leg (b): a non-host member review alone validates", async () => {
    await addSession(S2);
    await addParticipant(S2, P1, false);
    await addReview(S2, P1);
    expect(await validatedCount()).toBe(2);
  });
  it("host's own review alone never validates", async () => {
    await addSession(S3);
    await addReview(S3, HOST);
    expect(await validatedCount()).toBe(2);
  });
  it("leg (c): 10+ distinct non-host joins validates; 9 does not", async () => {
    await addSession(S4);
    for (let i = 0; i < 9; i++) {
      await addParticipant(S4, `99999999-9999-4999-8999-99999999999${i}`, false);
    }
    expect(await validatedCount()).toBe(2);
    await addParticipant(S4, "99999999-9999-4999-8999-999999999999", false);
    expect(await validatedCount()).toBe(3);
  });
  it("sessions under 20 minutes cannot validate even with legs", async () => {
    await addSession(S5, { minutes: 10 });
    await addParticipant(S5, P1, true);
    await addReview(S5, P1);
    expect(await validatedCount()).toBe(3);
  });
  it("cancelled sessions are excluded", async () => {
    await addSession("66666666-6666-4666-8666-666666666666", { status: "cancelled" });
    await addParticipant("66666666-6666-4666-8666-666666666666", P1, true);
    expect(await validatedCount()).toBe(3);
  });
});

describe("xp anti-farm decay + daily cap", () => {
  it("first attended session pays full 40", async () => {
    await addSession("f1111111-1111-4111-8111-111111111111");
    await addParticipant("f1111111-1111-4111-8111-111111111111", P2, true);
    expect(await attendedXp("f1111111-1111-4111-8111-111111111111", P2)).toBe(40);
  });
  it("second attended session with the same host decays to 20 (50%)", async () => {
    await addSession("f2222222-2222-4222-8222-222222222222");
    await addParticipant("f2222222-2222-4222-8222-222222222222", P2, true);
    expect(await attendedXp("f2222222-2222-4222-8222-222222222222", P2)).toBe(20);
    expect(await anomalyKinds(P2)).toContain("repeat_roster_decay");
  });
  it("daily cap blocks a third XP-awarding session the same day and logs it", async () => {
    await addSession("f3333333-3333-4333-8333-333333333333");
    await addParticipant("f3333333-3333-4333-8333-333333333333", P2, true);
    expect(await attendedXp("f3333333-3333-4333-8333-333333333333", P2)).toBe(0);
    expect(await anomalyKinds(P2)).toContain("daily_cap_block");
  });
});

describe("host +80 on every session instance (owner ruling 8 Dec 2026)", () => {
  it("recurring CHILD session pays host +80 once at 3 distinct non-host joins", async () => {
    const CHILD = "77777777-7777-4777-8777-777777777777";
    await addSession(CHILD);
    await db.query(`UPDATE public.sessions SET parent_session_id = $1::uuid WHERE id = $2::uuid`, [S1, CHILD]);
    await addParticipant(CHILD, "aaaa0000-0000-4000-8000-000000000001", false);
    await addParticipant(CHILD, "aaaa0000-0000-4000-8000-000000000002", false);
    await addParticipant(CHILD, "aaaa0000-0000-4000-8000-000000000003", false);
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.xp_events
        WHERE user_id = $1::uuid AND reason = 'session_hosted' AND ref_id = $2::uuid AND amount = 80`,
      [HOST, CHILD],
    );
    expect(rows[0].n).toBe(1);
    // fourth join does not double-pay
    await addParticipant(CHILD, "aaaa0000-0000-4000-8000-000000000004", false);
    const { rows: again } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.xp_events
        WHERE user_id = $1::uuid AND reason = 'session_hosted' AND ref_id = $2::uuid`,
      [HOST, CHILD],
    );
    expect(again[0].n).toBe(1);
  });
});

describe("review_submitted +10 stopped", () => {
  it("trigger is dropped and no review_submitted XP is minted", async () => {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_trigger WHERE tgname = 'session_review_award_xp'`,
    );
    expect(rows[0].n).toBe(0);
    await db.query(
      `INSERT INTO public.session_reviews (id, session_id, reviewer_id, reviewer_kind, status)
       VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'member', 'visible')`,
      [S1, P2],
    );
    const { rows: xp } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.xp_events WHERE reason = 'review_submitted'`,
    );
    expect(xp[0].n).toBe(0);
  });
});
