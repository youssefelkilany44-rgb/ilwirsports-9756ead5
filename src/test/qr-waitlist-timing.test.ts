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
  // INSERT-only model (no UPDATE/DELETE permission in tooling role) —
  // simulate each "tick" of the polling timeline as a separate session.
  // Same participant + free fee, only `participant.status` differs per tick.
  const ticks = [
    { tick: "t1_waitlist", status: "waitlist" },
    { tick: "t2_repoll_waitlist", status: "waitlist" },
    { tick: "t3_promoted_joined", status: "joined" },
    { tick: "t4_attended", status: "attended" },
    { tick: "t5_left", status: "left" },
    { tick: "t6_reflap_waitlist", status: "waitlist" },
  ];
  const decls = ticks.map((_, i) => `s${i} uuid := gen_random_uuid();`).join("\n  ");
  const inserts = ticks
    .map(
      (_, i) =>
        `(s${i}, host_id, 'qr-wait-tick-${i}', now()+interval '1d', now()+interval '1d 1h', 10, 0, 'MYR', 'public'::public.session_visibility, 'scheduled'::public.session_status)`,
    )
    .join(",\n    ");
  const parts = ticks
    .map((t, i) => `(s${i}, pid, '${t.status}'::public.participant_status)`)
    .join(",\n    ");
  const raises = ticks
    .map(
      (t, i) =>
        `RAISE NOTICE 'TICK=${t.tick}|${t.status}|%', public.is_session_unlocked(s${i}, pid);`,
    )
    .join("\n  ");
  const sql = `
BEGIN;
DO $$
DECLARE
  host_id uuid := '${host}';
  pid uuid := '${participant}';
  ${decls}
BEGIN
  INSERT INTO public.sessions (id, host_id, title, start_at, end_at, capacity, fee_cents, currency, visibility, status) VALUES
    ${inserts};
  INSERT INTO public.session_participants (session_id, user_id, status) VALUES
    ${parts};
  ${raises}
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
  // describe.skip still RUNS this callback at collection; guard the psql call so
  // it doesn't ENOENT on machines without a local Postgres (the `it`s are skipped).
  const snaps = HAS_DB ? runTimingMatrix() : [];

  it("captured every transition tick", () => {
    expect(snaps.map((s) => s.tick)).toEqual([
      "t1_waitlist",
      "t2_repoll_waitlist",
      "t3_promoted_joined",
      "t4_attended",
      "t5_left",
      "t6_reflap_waitlist",
    ]);
  });

  it.each([
    ["t1_waitlist", false],
    ["t2_repoll_waitlist", false],
    ["t3_promoted_joined", true],
    ["t4_attended", true],
    ["t5_left", false],
    ["t6_reflap_waitlist", false],
  ] as const)("[%s] unlocked=%s", (tick, expected) => {
    const s = snaps.find((x) => x.tick === tick)!;
    expect(s, `missing ${tick}`).toBeTruthy();
    expect(s.unlocked).toBe(expected);
  });

  it("only joined/attended ticks ever unlock; every other status stays locked", () => {
    for (const s of snaps) {
      const allowed = s.status === "joined" || s.status === "attended";
      expect(s.unlocked, `tick=${s.tick} status=${s.status} unlocked=${s.unlocked}`).toBe(allowed);
    }
  });
});
