/**
 * Regression matrix for the unified session unlock predicate.
 *
 * Verifies that `public.is_session_unlocked` and
 * `public.can_access_session_chat` return the EXACT same boolean for every
 * (session type × participant status × payment status) cell — so the QR pass
 * and session chat can never silently drift apart.
 *
 * Seeds disposable rows inside a single transaction and rolls back at the
 * end (no test data persists). Skipped automatically when the sandbox
 * doesn't expose the managed Postgres env vars.
 */
import { describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";

const HAS_DB = !!process.env.PGHOST;
const d = HAS_DB ? describe : describe.skip;

type Row = { scenario: string; unlocked: boolean; chat: boolean; expected: boolean };

const SCENARIOS = [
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
] as const;

function pickUserIds(): { host: string; participant: string } {
  // sessions.host_id and session_participants.user_id are FKs to auth.users.
  // Pick two real ids from profiles (which mirrors auth.users).
  const out = execFileSync(
    "psql",
    ["-tA", "-c", "SELECT id FROM public.profiles ORDER BY created_at LIMIT 2"],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (out.length < 2) throw new Error("Need at least 2 profile ids to seed matrix");
  return { host: out[0], participant: out[1] };
}

function runMatrix(): Row[] {
  const { host, participant } = pickUserIds();

  // One session per scenario (so a single participant row covers each cell).
  // Wrapped in a single transaction with ROLLBACK at the end.
  const sql = `
BEGIN;
DO $$
DECLARE
  host_id uuid := '${host}';
  participant_id uuid := '${participant}';
  s_host uuid := gen_random_uuid();
  s_fj   uuid := gen_random_uuid();
  s_fa   uuid := gen_random_uuid();
  s_fw   uuid := gen_random_uuid();
  s_pn   uuid := gen_random_uuid();
  s_pp   uuid := gen_random_uuid();
  s_pr   uuid := gen_random_uuid();
  s_pa   uuid := gen_random_uuid();
  s_pw   uuid := gen_random_uuid();
  s_str  uuid := gen_random_uuid();
  stranger_uid uuid := gen_random_uuid();
BEGIN
  -- Free sessions
  INSERT INTO public.sessions (id, host_id, title, start_at, end_at, capacity, fee_cents, currency, visibility, status)
  VALUES
    (s_host, host_id, 'rls-host', now()+interval '1d', now()+interval '1d 1h', 10, 0, 'MYR', 'public', 'scheduled'),
    (s_fj,   host_id, 'rls-fj',   now()+interval '1d', now()+interval '1d 1h', 10, 0, 'MYR', 'public', 'scheduled'),
    (s_fa,   host_id, 'rls-fa',   now()+interval '1d', now()+interval '1d 1h', 10, 0, 'MYR', 'public', 'scheduled'),
    (s_fw,   host_id, 'rls-fw',   now()+interval '1d', now()+interval '1d 1h', 10, 0, 'MYR', 'public', 'scheduled'),
    (s_pn,   host_id, 'rls-pn',   now()+interval '1d', now()+interval '1d 1h', 10, 1500, 'MYR', 'public', 'scheduled'),
    (s_pp,   host_id, 'rls-pp',   now()+interval '1d', now()+interval '1d 1h', 10, 1500, 'MYR', 'public', 'scheduled'),
    (s_pr,   host_id, 'rls-pr',   now()+interval '1d', now()+interval '1d 1h', 10, 1500, 'MYR', 'public', 'scheduled'),
    (s_pa,   host_id, 'rls-pa',   now()+interval '1d', now()+interval '1d 1h', 10, 1500, 'MYR', 'public', 'scheduled'),
    (s_pw,   host_id, 'rls-pw',   now()+interval '1d', now()+interval '1d 1h', 10, 1500, 'MYR', 'public', 'scheduled'),
    (s_str,  host_id, 'rls-str',  now()+interval '1d', now()+interval '1d 1h', 10, 1500, 'MYR', 'public', 'scheduled');

  INSERT INTO public.session_participants (session_id, user_id, status) VALUES
    (s_fj, participant_id, 'joined'),
    (s_fa, participant_id, 'attended'),
    (s_fw, participant_id, 'waitlist'),
    (s_pn, participant_id, 'joined'),
    (s_pp, participant_id, 'joined'),
    (s_pr, participant_id, 'joined'),
    (s_pa, participant_id, 'joined'),
    (s_pw, participant_id, 'waitlist');

  INSERT INTO public.participant_payments (session_id, user_id, method, status) VALUES
    (s_pp, participant_id, 'upload', 'pending'),
    (s_pr, participant_id, 'upload', 'rejected'),
    (s_pa, participant_id, 'upload', 'approved');

  RAISE NOTICE 'ROW=host|%|%|true',
    public.is_session_unlocked(s_host, host_id),
    public.can_access_session_chat(s_host, host_id);
  RAISE NOTICE 'ROW=free_joined|%|%|true',
    public.is_session_unlocked(s_fj, participant_id),
    public.can_access_session_chat(s_fj, participant_id);
  RAISE NOTICE 'ROW=free_attended|%|%|true',
    public.is_session_unlocked(s_fa, participant_id),
    public.can_access_session_chat(s_fa, participant_id);
  RAISE NOTICE 'ROW=free_waitlist|%|%|false',
    public.is_session_unlocked(s_fw, participant_id),
    public.can_access_session_chat(s_fw, participant_id);
  RAISE NOTICE 'ROW=paid_no_pay|%|%|false',
    public.is_session_unlocked(s_pn, participant_id),
    public.can_access_session_chat(s_pn, participant_id);
  RAISE NOTICE 'ROW=paid_pending|%|%|false',
    public.is_session_unlocked(s_pp, participant_id),
    public.can_access_session_chat(s_pp, participant_id);
  RAISE NOTICE 'ROW=paid_rejected|%|%|false',
    public.is_session_unlocked(s_pr, participant_id),
    public.can_access_session_chat(s_pr, participant_id);
  RAISE NOTICE 'ROW=paid_approved|%|%|true',
    public.is_session_unlocked(s_pa, participant_id),
    public.can_access_session_chat(s_pa, participant_id);
  RAISE NOTICE 'ROW=paid_waitlist|%|%|false',
    public.is_session_unlocked(s_pw, participant_id),
    public.can_access_session_chat(s_pw, participant_id);
  RAISE NOTICE 'ROW=stranger|%|%|false',
    public.is_session_unlocked(s_str, stranger_uid),
    public.can_access_session_chat(s_str, stranger_uid);
END $$;
ROLLBACK;
`;

  // Pipe SQL via stdin so newlines aren't mangled. psql writes RAISE NOTICE
  // to stderr — merge stderr into stdout for parsing + diagnostics.
  const res = spawnSync("psql", ["-v", "ON_ERROR_STOP=1", "-q"], {
    encoding: "utf8",
    input: sql,
  });
  const merged = (res.stdout ?? "") + (res.stderr ?? "");
  if (res.status !== 0 || /^ERROR:/m.test(merged)) {
    throw new Error(`psql seeding failed (exit ${res.status}):\n${merged}`);
  }
  const lines = merged.split("\n").filter((l) => l.includes("ROW="));
  return lines.map((line) => {
    const m = line.match(/ROW=([a-z_]+)\|([tf]|true|false)\|([tf]|true|false)\|(true|false)/);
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
  // describe.skip still runs this callback at collection; guard the psql call so
  // it doesn't ENOENT without a local Postgres (the `it`s are skipped anyway).
  const rows = HAS_DB ? runMatrix() : [];

  it("seeded all matrix scenarios", () => {
    expect(rows.map((r) => r.scenario).sort()).toEqual([...SCENARIOS].sort());
  });

  it.each(SCENARIOS)("[%s] unlock matches expected", (name) => {
    const row = rows.find((r) => r.scenario === name)!;
    expect(row, `missing scenario ${name}`).toBeTruthy();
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
