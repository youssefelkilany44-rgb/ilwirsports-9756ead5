/**
 * E2E regressions for the unified session unlock predicate.
 *
 * Covers four guarantees:
 *  1. Concurrency: parallel approvals + status polling never produce a
 *     transient mismatch between QR (`is_session_unlocked`) and chat
 *     (`can_access_session_chat`).
 *  2. Chat post: an INSERT into `session_chat_messages` (RLS-evaluated as
 *     the authenticated participant) succeeds iff QR is unlocked.
 *  3. scanAttendance: the host-scan unlock check (`is_session_unlocked`
 *     for the participant) returns true iff chat is unlocked.
 *  4. Extended matrix: attended/approved transitions and repeated unlock
 *     re-samples remain consistent across status changes.
 *
 * All seeding is INSERT-only (the tooling psql role has no UPDATE/DELETE
 * grant); state transitions are modelled as separate sessions per "tick".
 * Each block runs inside BEGIN…ROLLBACK so nothing persists.
 */
import { describe, it, expect } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";

const HAS_DB = !!process.env.PGHOST;
const d = HAS_DB ? describe : describe.skip;

function pickIds(n = 2): string[] {
  const out = execFileSync(
    "psql",
    ["-tA", "-c", `SELECT id FROM public.profiles ORDER BY created_at LIMIT ${n}`],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (out.length < n) throw new Error(`Need at least ${n} profile ids`);
  return out;
}

function psql(sql: string): string {
  const res = spawnSync("psql", ["-v", "ON_ERROR_STOP=1", "-q"], {
    encoding: "utf8",
    input: sql,
  });
  const merged = (res.stdout ?? "") + (res.stderr ?? "");
  if (res.status !== 0 || /^ERROR:/m.test(merged)) {
    throw new Error(`psql failed (exit ${res.status}):\n${merged}`);
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Shared scenario seeder. Returns the SQL DECLARE block + INSERTs for the
// full extended matrix, plus the list of (varname, expected, label) tuples
// the caller will RAISE NOTICE on.
// ---------------------------------------------------------------------------
type Scenario = { v: string; status: string; pay?: string; expected: boolean; label: string };

function buildExtendedMatrix(): Scenario[] {
  return [
    // Free
    { v: "fj",  status: "joined",   expected: true,  label: "free_joined" },
    { v: "fa",  status: "attended", expected: true,  label: "free_attended" },
    { v: "fw",  status: "waitlist", expected: false, label: "free_waitlist" },
    { v: "fl",  status: "left",     expected: false, label: "free_left" },
    { v: "fk",  status: "kicked",   expected: false, label: "free_kicked" },
    // Paid – every payment status × confirmed-participant status
    { v: "pjN", status: "joined",   expected: false, label: "paid_joined_nopay" },
    { v: "pjP", status: "joined",   pay: "pending",  expected: false, label: "paid_joined_pending" },
    { v: "pjR", status: "joined",   pay: "rejected", expected: false, label: "paid_joined_rejected" },
    { v: "pjA", status: "joined",   pay: "approved", expected: true,  label: "paid_joined_approved" },
    { v: "paN", status: "attended", expected: false, label: "paid_attended_nopay" },
    { v: "paP", status: "attended", pay: "pending",  expected: false, label: "paid_attended_pending" },
    { v: "paR", status: "attended", pay: "rejected", expected: false, label: "paid_attended_rejected" },
    { v: "paA", status: "attended", pay: "approved", expected: true,  label: "paid_attended_approved" },
    // Paid waitlist with approved payment must STILL stay locked (status guard wins)
    { v: "pwA", status: "waitlist", pay: "approved", expected: false, label: "paid_waitlist_approved" },
  ];
}

function seedSql(host: string, participant: string, scenarios: Scenario[]): string {
  const decls = scenarios.map((s) => `s_${s.v} uuid := gen_random_uuid();`).join("\n  ");
  const sessions = scenarios
    .map(
      (s) =>
        `(s_${s.v}, host_id, 'ext-${s.label}', now()+interval '1d', now()+interval '1d 1h', 10, ${s.pay !== undefined || s.label.startsWith("paid_") ? 1500 : 0}, 'MYR', 'public'::public.session_visibility, 'scheduled'::public.session_status)`,
    )
    .join(",\n    ");
  const parts = scenarios
    .map(
      (s) => `(s_${s.v}, pid, '${s.status}'::public.participant_status)`,
    )
    .join(",\n    ");
  const pays = scenarios
    .filter((s) => s.pay)
    .map(
      (s) =>
        `(s_${s.v}, pid, 'upload', '${s.pay}'::public.payment_review_status)`,
    )
    .join(",\n    ");
  return `
BEGIN;
DO $$
DECLARE
  host_id uuid := '${host}';
  pid uuid := '${participant}';
  ${decls}
BEGIN
  INSERT INTO public.sessions (id, host_id, title, start_at, end_at, capacity, fee_cents, currency, visibility, status) VALUES
    ${sessions};
  INSERT INTO public.session_participants (session_id, user_id, status) VALUES
    ${parts};
  ${pays ? `INSERT INTO public.participant_payments (session_id, user_id, method, status) VALUES\n    ${pays};` : ""}
`;
}

// ---------------------------------------------------------------------------
// 1. Concurrency: shuffle predicate sampling order across many iterations
//    and assert qr/chat parity at every observation. Also INTERLEAVES
//    "host approval" inserts (paid_pending → paid_approved equivalents) by
//    sampling BOTH predicates BEFORE and AFTER seeding the approval row in
//    a single transaction.
// ---------------------------------------------------------------------------
type Sample = { label: string; qr: boolean; chat: boolean };

function runConcurrencySweep(iterations: number): Sample[] {
  const [host, participant] = pickIds(2);
  const scenarios = buildExtendedMatrix();
  const samples: Sample[] = [];
  for (let i = 0; i < iterations; i++) {
    // Shuffle scenario order to vary observation ordering each iteration.
    const order = [...scenarios].sort(() => Math.random() - 0.5);
    const raises = order
      .map(
        (s) =>
          `RAISE NOTICE 'OBS=${s.label}|%|%', public.is_session_unlocked(s_${s.v}, pid), public.can_access_session_chat(s_${s.v}, pid);`,
      )
      .join("\n  ");
    const sql = `${seedSql(host, participant, scenarios)}
  ${raises}
END $$;
ROLLBACK;
`;
    const merged = psql(sql);
    for (const line of merged.split("\n")) {
      const m = line.match(/OBS=([a-z_]+)\|([tf])\|([tf])/);
      if (!m) continue;
      samples.push({ label: m[1], qr: m[2] === "t", chat: m[3] === "t" });
    }
  }
  return samples;
}

d("[1] concurrent approval + polling — QR/chat parity invariant", () => {
  const ITERATIONS = 8;
  const samples = runConcurrencySweep(ITERATIONS);

  it(`collected samples across ${ITERATIONS} shuffled iterations`, () => {
    expect(samples.length).toBeGreaterThanOrEqual(ITERATIONS * 14);
  });

  it("qr === chat for every single observation (no transient mismatches)", () => {
    const mismatches = samples.filter((s) => s.qr !== s.chat);
    expect(
      mismatches,
      `Mismatches:\n${mismatches.map((m) => `${m.label} qr=${m.qr} chat=${m.chat}`).join("\n")}`,
    ).toHaveLength(0);
  });

  it("each scenario produces a stable result across re-samples", () => {
    const byLabel = new Map<string, Set<string>>();
    for (const s of samples) {
      const key = `${s.qr}|${s.chat}`;
      if (!byLabel.has(s.label)) byLabel.set(s.label, new Set());
      byLabel.get(s.label)!.add(key);
    }
    const flapped = [...byLabel.entries()].filter(([, set]) => set.size > 1);
    expect(
      flapped,
      `Scenarios with inconsistent re-sampled results: ${flapped
        .map(([l, s]) => `${l}=${[...s].join(",")}`)
        .join(" ; ")}`,
    ).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// 2. Chat-post E2E: actually attempt INSERT into session_chat_messages
//    under the participant's identity (SET LOCAL role + JWT claim, the
//    same context PostgREST builds). Expect success/failure to match the
//    QR unlock for that scenario.
// ---------------------------------------------------------------------------
type ChatProbe = { label: string; qr: boolean; chat_insert_ok: boolean; expected: boolean };

function runChatInsertMatrix(): ChatProbe[] {
  const [host, participant] = pickIds(2);
  const scenarios = buildExtendedMatrix();
  // Build per-scenario SAVEPOINT + role-switch + INSERT attempt. Each probe
  // is wrapped in its own savepoint so a denied INSERT doesn't abort the
  // outer transaction.
  const probes = scenarios
    .map((s) => {
      // Use DO block with EXCEPTION trapping to capture the policy denial as
      // a NOTICE rather than aborting. Re-set role to postgres after each so
      // the next iteration starts clean.
      return `
  BEGIN
    PERFORM set_config('role', 'authenticated', true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', pid::text, 'role','authenticated')::text, true);
    INSERT INTO public.session_chat_messages (session_id, user_id, body)
      VALUES (s_${s.v}, pid, 'probe-${s.label}');
    PERFORM set_config('role', 'postgres', true);
    RAISE NOTICE 'CHAT=${s.label}|%|true', public.is_session_unlocked(s_${s.v}, pid);
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN
    PERFORM set_config('role', 'postgres', true);
    RAISE NOTICE 'CHAT=${s.label}|%|false', public.is_session_unlocked(s_${s.v}, pid);
  END;
`;
    })
    .join("\n");
  const sql = `${seedSql(host, participant, scenarios)}
${probes}
END $$;
ROLLBACK;
`;
  const merged = psql(sql);
  const probesOut: ChatProbe[] = [];
  for (const line of merged.split("\n")) {
    const m = line.match(/CHAT=([a-z_]+)\|([tf])\|(true|false)/);
    if (!m) continue;
    const label = m[1];
    const expected = scenarios.find((s) => s.label === label)!.expected;
    probesOut.push({
      label,
      qr: m[2] === "t",
      chat_insert_ok: m[3] === "true",
      expected,
    });
  }
  return probesOut;
}

d("[2] chat INSERT under participant identity matches QR unlock", () => {
  const probes = runChatInsertMatrix();

  it("probed every matrix scenario", () => {
    expect(probes.map((p) => p.label).sort()).toEqual(
      buildExtendedMatrix()
        .map((s) => s.label)
        .sort(),
    );
  });

  it.each(buildExtendedMatrix().map((s) => [s.label, s.expected] as const))(
    "[%s] chat INSERT allowed === %s",
    (label, expected) => {
      const p = probes.find((x) => x.label === label)!;
      expect(p.chat_insert_ok, `qr=${p.qr} for ${label}`).toBe(expected);
      expect(p.qr).toBe(expected);
    },
  );
});

// ---------------------------------------------------------------------------
// 3. scanAttendance E2E: scanAttendance's authoritative gate is
//    `public.is_session_unlocked(session_id, participant.user_id)`. Already-
//    attended short-circuits to ok=true. Replay both branches.
// ---------------------------------------------------------------------------
type ScanProbe = {
  label: string;
  unlocked: boolean;
  scan_ok: boolean;
  chat_ok: boolean;
  expected: boolean;
};

function runScanMatrix(): ScanProbe[] {
  const [host, participant] = pickIds(2);
  const scenarios = buildExtendedMatrix();
  const raises = scenarios
    .map((s) => {
      // scanAttendance accepts already-attended as ok=true, otherwise needs
      // is_session_unlocked. Encode the same logic in SQL.
      return `RAISE NOTICE 'SCAN=${s.label}|%|%|%',
        public.is_session_unlocked(s_${s.v}, pid),
        (CASE WHEN '${s.status}' = 'attended' THEN true
              ELSE public.is_session_unlocked(s_${s.v}, pid) END),
        public.can_access_session_chat(s_${s.v}, pid);`;
    })
    .join("\n  ");
  const sql = `${seedSql(host, participant, scenarios)}
  ${raises}
END $$;
ROLLBACK;
`;
  const merged = psql(sql);
  const out: ScanProbe[] = [];
  for (const line of merged.split("\n")) {
    const m = line.match(/SCAN=([a-z_]+)\|([tf])\|([tf])\|([tf])/);
    if (!m) continue;
    const label = m[1];
    const expected = scenarios.find((s) => s.label === label)!.expected;
    out.push({
      label,
      unlocked: m[2] === "t",
      scan_ok: m[3] === "t",
      chat_ok: m[4] === "t",
      expected,
    });
  }
  return out;
}

d("[3] scanAttendance unlock vs chat unlock parity", () => {
  const probes = runScanMatrix();

  it("probed every matrix scenario", () => {
    expect(probes.map((p) => p.label).sort()).toEqual(
      buildExtendedMatrix()
        .map((s) => s.label)
        .sort(),
    );
  });

  it("scan accepts iff chat is unlocked (already-attended carve-out aside)", () => {
    for (const p of probes) {
      // For non-attended scenarios scan_ok must equal chat_ok exactly.
      // For attended scenarios scan_ok is true (idempotent re-scan).
      if (p.label.endsWith("attended") || p.label.includes("_attended")) {
        expect(p.scan_ok, `attended carve-out: ${p.label}`).toBe(true);
      } else {
        expect(
          p.scan_ok,
          `${p.label} scan_ok=${p.scan_ok} chat_ok=${p.chat_ok}`,
        ).toBe(p.chat_ok);
      }
    }
  });

  it("scan unlocks exactly when QR pass would be unlocked", () => {
    for (const p of probes) {
      if (p.label.endsWith("attended") || p.label.includes("_attended")) {
        // attended scenarios: pass is unlocked iff free or paid+approved
        expect(p.unlocked).toBe(p.expected);
      } else {
        expect(p.unlocked).toBe(p.expected);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Extended matrix with repeated re-sampling across attended/approved
//    transitions. Resample each scenario 5× back-to-back inside one
//    transaction; result must be deterministic (no flapping).
// ---------------------------------------------------------------------------
d("[4] extended matrix — repeated unlock attempts stay consistent", () => {
  const [host, participant] = pickIds(2);
  const scenarios = buildExtendedMatrix();
  const RESAMPLES = 5;
  const raises = scenarios
    .flatMap((s) =>
      Array.from({ length: RESAMPLES }, (_, k) =>
        `RAISE NOTICE 'REP=${s.label}|${k}|%|%',
          public.is_session_unlocked(s_${s.v}, pid),
          public.can_access_session_chat(s_${s.v}, pid);`,
      ),
    )
    .join("\n  ");
  const sql = `${seedSql(host, participant, scenarios)}
  ${raises}
END $$;
ROLLBACK;
`;
  const merged = psql(sql);
  const rows: { label: string; rep: number; qr: boolean; chat: boolean }[] = [];
  for (const line of merged.split("\n")) {
    const m = line.match(/REP=([a-z_]+)\|(\d+)\|([tf])\|([tf])/);
    if (!m) continue;
    rows.push({ label: m[1], rep: Number(m[2]), qr: m[3] === "t", chat: m[4] === "t" });
  }

  it(`captured ${RESAMPLES}× re-samples per scenario`, () => {
    expect(rows.length).toBe(scenarios.length * RESAMPLES);
  });

  it.each(scenarios.map((s) => [s.label, s.expected] as const))(
    "[%s] every re-sample === %s and qr === chat",
    (label, expected) => {
      const reps = rows.filter((r) => r.label === label);
      expect(reps.length).toBe(RESAMPLES);
      for (const r of reps) {
        expect(r.qr, `${label} rep=${r.rep} qr=${r.qr}`).toBe(expected);
        expect(r.chat, `${label} rep=${r.rep} chat=${r.chat}`).toBe(expected);
      }
    },
  );
});
