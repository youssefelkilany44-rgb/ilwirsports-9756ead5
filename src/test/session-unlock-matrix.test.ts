/**
 * Regression matrix for the unified session unlock predicate.
 *
 * Verifies that `public.is_session_unlocked` and
 * `public.can_access_session_chat` return the EXACT same boolean for every
 * (session type × participant status × payment status) cell — so the QR pass
 * and session chat can never silently drift apart.
 *
 * The test seeds disposable rows inside a single transaction and rolls back
 * at the end (no test data persists). Skipped automatically when the
 * sandbox doesn't expose the managed Postgres env vars.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";

const HAS_DB = !!process.env.PGHOST;
const d = HAS_DB ? describe : describe.skip;

type Row = { scenario: string; unlocked: boolean; chat: boolean; expected: boolean };

function runMatrix(): Row[] {
  // One transactional psql invocation: seed → assert → rollback.
  // We emit a CSV-ish line per scenario and parse it back in JS.
  const sql = `
BEGIN;
DO $$
DECLARE
  host_id uuid := gen_random_uuid();
  free_sid uuid := gen_random_uuid();
  paid_sid uuid := gen_random_uuid();
  u_free_joined uuid := gen_random_uuid();
  u_free_wait   uuid := gen_random_uuid();
  u_free_attended uuid := gen_random_uuid();
  u_paid_no_pay uuid := gen_random_uuid();
  u_paid_pending uuid := gen_random_uuid();
  u_paid_rejected uuid := gen_random_uuid();
  u_paid_approved uuid := gen_random_uuid();
  u_paid_wait uuid := gen_random_uuid();
  u_stranger uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.sessions (id, host_id, title, start_at, end_at, capacity, fee_cents, currency, visibility, status, sport_id)
  VALUES
    (free_sid, host_id, 'rls-test-free', now() + interval '1 day', now() + interval '1 day 1 hour', 10, 0, 'MYR', 'public', 'scheduled', NULL),
    (paid_sid, host_id, 'rls-test-paid', now() + interval '1 day', now() + interval '1 day 1 hour', 10, 1500, 'MYR', 'public', 'scheduled', NULL);

  INSERT INTO public.session_participants (session_id, user_id, status) VALUES
    (free_sid, u_free_joined,   'joined'),
    (free_sid, u_free_wait,     'waitlist'),
    (free_sid, u_free_attended, 'attended'),
    (paid_sid, u_paid_no_pay,   'joined'),
    (paid_sid, u_paid_pending,  'joined'),
    (paid_sid, u_paid_rejected, 'joined'),
    (paid_sid, u_paid_approved, 'joined'),
    (paid_sid, u_paid_wait,     'waitlist');

  INSERT INTO public.participant_payments (session_id, user_id, method, status) VALUES
    (paid_sid, u_paid_pending,  'receipt', 'pending'),
    (paid_sid, u_paid_rejected, 'receipt', 'rejected'),
    (paid_sid, u_paid_approved, 'receipt', 'approved');

  -- Emit one row per scenario: scenario|unlocked|chat|expected
  RAISE NOTICE 'ROW=host|%|%|true',
    public.is_session_unlocked(paid_sid, host_id),
    public.can_access_session_chat(paid_sid, host_id);
  RAISE NOTICE 'ROW=free_joined|%|%|true',
    public.is_session_unlocked(free_sid, u_free_joined),
    public.can_access_session_chat(free_sid, u_free_joined);
  RAISE NOTICE 'ROW=free_attended|%|%|true',
    public.is_session_unlocked(free_sid, u_free_attended),
    public.can_access_session_chat(free_sid, u_free_attended);
  RAISE NOTICE 'ROW=free_waitlist|%|%|false',
    public.is_session_unlocked(free_sid, u_free_wait),
    public.can_access_session_chat(free_sid, u_free_wait);
  RAISE NOTICE 'ROW=paid_no_pay|%|%|false',
    public.is_session_unlocked(paid_sid, u_paid_no_pay),
    public.can_access_session_chat(paid_sid, u_paid_no_pay);
  RAISE NOTICE 'ROW=paid_pending|%|%|false',
    public.is_session_unlocked(paid_sid, u_paid_pending),
    public.can_access_session_chat(paid_sid, u_paid_pending);
  RAISE NOTICE 'ROW=paid_rejected|%|%|false',
    public.is_session_unlocked(paid_sid, u_paid_rejected),
    public.can_access_session_chat(paid_sid, u_paid_rejected);
  RAISE NOTICE 'ROW=paid_approved|%|%|true',
    public.is_session_unlocked(paid_sid, u_paid_approved),
    public.can_access_session_chat(paid_sid, u_paid_approved);
  RAISE NOTICE 'ROW=paid_waitlist|%|%|false',
    public.is_session_unlocked(paid_sid, u_paid_wait),
    public.can_access_session_chat(paid_sid, u_paid_wait);
  RAISE NOTICE 'ROW=stranger|%|%|false',
    public.is_session_unlocked(paid_sid, u_stranger),
    public.can_access_session_chat(paid_sid, u_stranger);
END $$;
ROLLBACK;
`;
  const out = execFileSync("psql", ["-v", "ON_ERROR_STOP=1", "-q", "-c", sql], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  // psql writes RAISE NOTICE to stderr — we re-route by capturing both.
  const combined = out + (execFileSync("true", [], { encoding: "utf8" }) || "");
  // Re-run through stderr capture (execFileSync above only returns stdout).
  // Easiest: rerun and merge — but to avoid double-seeding cost, parse stdout
  // first; if empty, fall back to the second invocation that captures stderr.
  const lines = combined.split("\n").filter((l) => l.includes("ROW="));
  if (lines.length === 0) {
    // psql emits NOTICE on stderr — re-run with stderr merged into stdout.
    const merged = execFileSync(
      "bash",
      ["-c", `psql -v ON_ERROR_STOP=1 -q -c ${JSON.stringify(sql)} 2>&1`],
      { encoding: "utf8" },
    );
    for (const l of merged.split("\n")) {
      if (l.includes("ROW=")) lines.push(l);
    }
  }
  return lines.map((line) => {
    const m = line.match(/ROW=([^|]+)\|([tf]|true|false)\|([tf]|true|false)\|(true|false)/);
    if (!m) throw new Error(`Unparseable line: ${line}`);
    const toBool = (v: string) => v === "t" || v === "true";
    return {
      scenario: m[1],
      unlocked: toBool(m[2]),
      chat: toBool(m[3]),
      expected: toBool(m[4]),
    };
  });
}

d("session unlock matrix (DB-backed)", () => {
  const rows = runMatrix();

  it("seeded all 10 scenarios", () => {
    expect(rows.map((r) => r.scenario)).toEqual([
      "host",
      "free_joined",
      "free_attended",
      "free_waitlist",
      "paid_no_pay",
      "paid_pending",
      "paid_rejected",
      "paid_approved",
      "paid_waitlist",
      "stranger",
    ]);
  });

  it.each([
    "host",
    "free_joined",
    "free_attended",
    "free_waitlist",
    "paid_no_pay",
    "paid_pending",
    "paid_rejected",
    "paid_approved",
    "paid_waitlist",
    "stranger",
  ])("[%s] unlock matches expected", (name) => {
    const row = rows.find((r) => r.scenario === name)!;
    expect(row.unlocked).toBe(row.expected);
  });

  it("QR unlock and chat access agree for every scenario", () => {
    for (const r of rows) {
      expect(
        r.unlocked === r.chat,
        `Mismatch on ${r.scenario}: unlocked=${r.unlocked} chat=${r.chat}`,
      ).toBe(true);
    }
  });
});
