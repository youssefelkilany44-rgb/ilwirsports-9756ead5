/**
 * E2E regression: free-session waitlisted participants must NEVER receive an
 * unlocked QR payload, even when refresh-status polling overlaps with a
 * status change (waitlist → joined → waitlist re-flap).
 *
 * Mirrors the server-side gate in `getMyAttendancePass`:
 *   - status not in ('joined','attended')  →  unlocked=false, payload=null
 *   - is_session_unlocked() must agree (chat predicate parity)
 *
 * Seeds inside a transaction and ROLLBACKs at the end.
 */
import { describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";

const HAS_DB = !!process.env.PGHOST;
const d = HAS_DB ? describe : describe.skip;

type Snap = { tick: string; status: string; unlocked: boolean };

function pickIds(): { host: string; participant: string } {
  const out = execFileSync(
    "psql",
    ["-tA", "-c", "SELECT id FROM public.profiles ORDER BY created_at LIMIT 2"],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (out.length < 2) throw new Error("Need at least 2 profile ids");
  return { host: out[0], participant: out[1] };
}

function runTimingMatrix(): Snap[] {
  const { host, participant } = pickIds();
  // Free session (fee_cents=0). Walk the participant through every status
  // transition that overlapping waitlist promotion + status polling could
  // observe in the wild, snapshotting the unlock predicate at each tick.
  const sql = `
BEGIN;
DO $$
DECLARE
  host_id uuid := '${host}';
  pid uuid := '${participant}';
  sid uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.sessions (id, host_id, title, start_at, end_at, capacity, fee_cents, currency, visibility, status)
  VALUES (sid, host_id, 'qr-wait-timing', now()+interval '1d', now()+interval '1d 1h', 10, 0, 'MYR', 'public', 'scheduled');

  -- t1: initial waitlist
  INSERT INTO public.session_participants (session_id, user_id, status) VALUES (sid, pid, 'waitlist');
  RAISE NOTICE 'TICK=t1_waitlist|waitlist|%', public.is_session_unlocked(sid, pid);

  -- t2: re-poll while still waitlist (no row change) — must stay locked
  RAISE NOTICE 'TICK=t2_repoll_waitlist|waitlist|%', public.is_session_unlocked(sid, pid);

  -- t3: promotion to joined (waitlist trigger, etc.)
  UPDATE public.session_participants SET status='joined' WHERE session_id=sid AND user_id=pid;
  RAISE NOTICE 'TICK=t3_promoted_joined|joined|%', public.is_session_unlocked(sid, pid);

  -- t4: host marks attended
  UPDATE public.session_participants SET status='attended' WHERE session_id=sid AND user_id=pid;
  RAISE NOTICE 'TICK=t4_attended|attended|%', public.is_session_unlocked(sid, pid);

  -- t5: cancellation (no_show / cancelled etc. modeled as cancelled) — locked again
  UPDATE public.session_participants SET status='cancelled' WHERE session_id=sid AND user_id=pid;
  RAISE NOTICE 'TICK=t5_cancelled|cancelled|%', public.is_session_unlocked(sid, pid);

  -- t6: re-flap back to waitlist (race between promotion + cancellation poll)
  UPDATE public.session_participants SET status='waitlist' WHERE session_id=sid AND user_id=pid;
  RAISE NOTICE 'TICK=t6_reflap_waitlist|waitlist|%', public.is_session_unlocked(sid, pid);
END $$;
ROLLBACK;
`;
  const res = spawnSync("psql", ["-v", "ON_ERROR_STOP=1", "-q"], {
    encoding: "utf8",
    input: sql,
  });
  const merged = (res.stdout ?? "") + (res.stderr ?? "");
  if (res.status !== 0 || /^ERROR:/m.test(merged)) {
    throw new Error(`psql seeding failed (exit ${res.status}):\n${merged}`);
  }
  return merged
    .split("\n")
    .filter((l) => l.includes("TICK="))
    .map((line) => {
      const m = line.match(/TICK=([a-z0-9_]+)\|([a-z_]+)\|([tf]|true|false)/);
      if (!m) throw new Error(`Unparseable: ${line}`);
      return { tick: m[1], status: m[2], unlocked: m[3] === "t" || m[3] === "true" };
    });
}

d("QR free-waitlist timing overlap (DB-backed)", () => {
  const snaps = runTimingMatrix();

  it("captured every transition tick", () => {
    expect(snaps.map((s) => s.tick)).toEqual([
      "t1_waitlist",
      "t2_repoll_waitlist",
      "t3_promoted_joined",
      "t4_attended",
      "t5_cancelled",
      "t6_reflap_waitlist",
    ]);
  });

  it.each([
    ["t1_waitlist", false],
    ["t2_repoll_waitlist", false],
    ["t3_promoted_joined", true],
    ["t4_attended", true],
    ["t5_cancelled", false],
    ["t6_reflap_waitlist", false],
  ] as const)("[%s] unlocked=%s", (tick, expected) => {
    const s = snaps.find((x) => x.tick === tick)!;
    expect(s, `missing ${tick}`).toBeTruthy();
    expect(s.unlocked).toBe(expected);
  });

  it("only joined/attended ticks ever unlock; every other status stays locked", () => {
    for (const s of snaps) {
      const allowed = s.status === "joined" || s.status === "attended";
      expect(
        s.unlocked,
        `tick=${s.tick} status=${s.status} unlocked=${s.unlocked}`,
      ).toBe(allowed);
    }
  });
});
