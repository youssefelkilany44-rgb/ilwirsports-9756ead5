import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Packet S1 — Session Co-Host Management & Attendance Check-in Authority.
 *
 * Server-function handlers are invoked directly with a mocked Supabase
 * client (the repo's established `handler: (fn) => fn` chain pattern, see
 * server-roster-rules.test.ts). The privileged `supabaseAdmin` import is
 * intercepted so no test touches a real database.
 */

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => null,
  getRequestHeader: () => null,
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));

const adminStubs = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: adminStubs,
}));

import { grantSessionCoHost, revokeSessionCoHost } from "@/lib/sessions.functions";
import { isAuthorizedScanner, scanAttendance } from "@/lib/attendance.functions";
import { coHostCan } from "@/lib/sessions/co-host-authority";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { __resetProfileCacheForTests } from "@/lib/profile-cache.server";

const HOST = "33333333-3333-4333-8333-333333333333";
const COHOST = "44444444-4444-4334-8434-444444444444";
const TARGET = "55555555-5555-4555-8555-555555555555";
const STRANGER = "66666666-6666-4666-8666-666666666666";
const PLAYER = "77777777-7777-4777-8777-777777777777";
const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const PARTICIPANT_ID = "22222222-2222-4222-8222-222222222222";

const adminFrom = supabaseAdmin.from as unknown as ReturnType<typeof vi.fn>;

let auditInserts: any[];
let inserts: Array<{ row: any }>;
let upserts: Array<{ row: any; conf: any }>;
let updates: Array<{ patch: any; steps: Array<[string, unknown]> }>;

/** Stub the privileged client: session read + co-host write + audit write. */
function stubAdmin(opts: {
  session?: any;
  sessionError?: { message: string };
  auditError?: { message: string };
  insertError?: { message: string; code?: string };
  upsertError?: { message: string };
  updateError?: { message: string };
}) {
  auditInserts = [];
  inserts = [];
  upserts = [];
  updates = [];
  adminFrom.mockImplementation((table: string) => {
    if (table === "sessions") {
      return {
        select: (_cols: string) => ({
          eq: (_k: string, _v: string) => ({
            maybeSingle: () =>
              Promise.resolve(
                opts.sessionError
                  ? { data: null, error: opts.sessionError }
                  : { data: opts.session ?? null, error: null },
              ),
          }),
        }),
      };
    }
    if (table === "session_co_hosts") {
      return {
        insert: (row: any) => {
          inserts.push({ row });
          return Promise.resolve(
            opts.insertError ? { error: opts.insertError } : { error: null },
          );
        },
        upsert: (row: any, conf: any) => {
          upserts.push({ row, conf });
          return Promise.resolve(
            opts.upsertError ? { error: opts.upsertError } : { error: null },
          );
        },
        update: (patch: any) => ({
          eq: (k1: string, v1: unknown) => ({
            eq: (k2: string, v2: unknown) => ({
              is: (k3: string, v3: unknown) => {
                updates.push({ patch, steps: [[k1, v1], [k2, v2], [k3, v3]] });
                return Promise.resolve(
                  opts.updateError ? { error: opts.updateError } : { error: null },
                );
              },
            }),
          }),
        }),
      };
    }
    if (table === "admin_audit_log") {
      return {
        insert: (row: any) => {
          auditInserts.push(row);
          return Promise.resolve(
            opts.auditError ? { error: opts.auditError } : { error: null },
          );
        },
      };
    }
    throw new Error(`unexpected admin table: ${table}`);
  });
}

const ACTIVE_COHOST_ROW = { user_id: COHOST, revoked_at: null };

/** Caller-scoped client for the scan flow (RLS self-read shape). */
function stubCaller(opts: { cohostRow?: any; sessionStatus?: string }) {
  const audits: any[] = [];
  const caller: any = {
    audits,
    from: (table: string) => {
      if (table === "session_co_hosts") {
        return {
          select: (_cols: string) => ({
            eq: (_k1: string, _v1: unknown) => ({
              eq: (_k2: string, _v2: unknown) => ({
                is: (_k3: string, _v3: unknown) => ({
                  maybeSingle: () =>
                    Promise.resolve({ data: opts.cohostRow ?? null, error: null }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "session_participants") {
        return {
          select: (_cols: string) => ({
            eq: (_k1: string, _v1: unknown) => ({
              eq: (_k2: string, _v2: unknown) => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: {
                      id: PARTICIPANT_ID,
                      user_id: PLAYER,
                      status: "joined",
                      attended_at: null,
                      reference_id: "REF-1",
                    },
                    error: null,
                  }),
              }),
            }),
          }),
          update: (_patch: any) => ({
            eq: (_k: string, _v: unknown) => Promise.resolve({ error: null }),
          }),
        };
      }
      if (table === "scan_audit_log") {
        return {
          insert: (row: any) => {
            audits.push(row);
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      if (table === "profiles") {
        return {
          select: (_cols: string) => ({
            in: (_k: string, _v: unknown) => Promise.resolve({ data: [], error: null }),
            eq: (_k: string, _v: unknown) => ({
              maybeSingle: () =>
                Promise.resolve({ data: { is_verified: true }, error: null }),
            }),
          }),
        };
      }
      throw new Error(`unexpected caller table: ${table}`);
    },
    rpc: (name: string) => {
      if (name === "is_session_unlocked") return Promise.resolve({ data: true });
      // Session 4 trust boundary: the scan path stamps attendance through the
      // authorized RPC (token-checked, SECURITY DEFINER) instead of a direct
      // table UPDATE. See reports/session4/LIVE_FINDINGS.md (F-02).
      if (name === "stamp_verified_attendance_by_host")
        return Promise.resolve({ data: { ok: true, changed: true }, error: null });
      // D1 challenge authority (migration 20260918): the mutating scan consumes
      // the one-time credential via consume_attendance_challenge. The mock
      // accepts the test credential the same way the RPC accepts a live one.
      if (name === "consume_attendance_challenge")
        return Promise.resolve({ data: { ok: true, changed: true }, error: null });
      throw new Error(`unexpected rpc: ${name}`);
    },
  };
  return caller;
}

function stubAdminSession() {
  stubAdmin({
    session: {
      id: SESSION_ID,
      host_id: HOST,
      title: " Friday Night Run ",
      status: "open",
      start_at: new Date(Date.now() + 3600_000).toISOString(),
      end_at: null,
    },
  });
}

const grantInput = { sessionId: SESSION_ID, targetUserId: TARGET };

describe("Packet S1 — session co-host management", () => {
  beforeEach(() => {
    __resetProfileCacheForTests();
  });

  it("s1-grant-by-host-ok: host granting a participant creates an active row and an audit entry", async () => {
    stubAdmin({ session: { id: SESSION_ID, host_id: HOST } });
    const res = await (grantSessionCoHost as any)({
      data: grantInput,
      context: { userId: HOST },
    });
    expect(res).toEqual({ success: true, sessionId: SESSION_ID, targetUserId: TARGET });

    // Plain insert: the only unique index is (session_id,user_id,revoked_at)
    // NULLS NOT DISTINCT, so an ON CONFLICT (session_id,user_id) target is invalid.
    expect(upserts).toHaveLength(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].row).toMatchObject({
      session_id: SESSION_ID,
      user_id: TARGET,
      granted_by: HOST,
      revoked_at: null,
    });

    expect(auditInserts).toHaveLength(1);
    expect(auditInserts[0]).toMatchObject({
      actor_id: HOST,
      action: "grant_session_co_host",
    });
    const auditBlob = JSON.stringify(auditInserts[0]);
    expect(auditBlob).toContain(SESSION_ID);
    expect(auditBlob).toContain(TARGET);

    // Negative check folded in: the host cannot co-host their own session.
    await expect(
      (grantSessionCoHost as any)({
        data: { sessionId: SESSION_ID, targetUserId: HOST },
        context: { userId: HOST },
      }),
    ).rejects.toThrow(/own session/);
  });

  it("s1-grant-by-nonhost-forbidden: a stranger cannot grant and writes nothing", async () => {
    stubAdmin({ session: { id: SESSION_ID, host_id: HOST } });
    await expect(
      (grantSessionCoHost as any)({ data: grantInput, context: { userId: STRANGER } }),
    ).rejects.toThrow("FORBIDDEN: Only the session host can grant co-host permissions.");
    expect(upserts).toHaveLength(0);
    expect(inserts).toHaveLength(0);
    expect(auditInserts).toHaveLength(0);
  });

  it("s1-grant-already-active-idempotent: a 23505 duplicate on an active row is success, audited", async () => {
    stubAdminSession();
    // Simulate the partial-unique violation: the target already holds an active row.
    stubAdmin({
      session: { id: SESSION_ID, host_id: HOST },
      insertError: { code: "23505", message: "duplicate key value violates unique constraint uq_active_co_host" },
    });
    const res = await (grantSessionCoHost as any)({
      data: grantInput,
      context: { userId: HOST },
    });
    expect(res).toEqual({ success: true, sessionId: SESSION_ID, targetUserId: TARGET });
    expect(inserts).toHaveLength(1);
    expect(auditInserts).toHaveLength(1);
    expect(auditInserts[0]).toMatchObject({ action: "grant_session_co_host" });
  });

  it("s1-grant-insert-error-surfaced: a non-duplicate insert error is thrown and not audited", async () => {
    stubAdmin({
      session: { id: SESSION_ID, host_id: HOST },
      insertError: { code: "42501", message: "permission denied for table session_co_hosts" },
    });
    await expect(
      (grantSessionCoHost as any)({ data: grantInput, context: { userId: HOST } }),
    ).rejects.toThrow("permission denied for table session_co_hosts");
    expect(auditInserts).toHaveLength(0);
  });

  it("s1-grant-by-cohost-forbidden: an active co-host cannot grant another user", async () => {
    stubAdmin({ session: { id: SESSION_ID, host_id: HOST } });
    await expect(
      (grantSessionCoHost as any)({ data: grantInput, context: { userId: COHOST } }),
    ).rejects.toThrow("FORBIDDEN: Only the session host can grant co-host permissions.");
    expect(upserts).toHaveLength(0);
    expect(auditInserts).toHaveLength(0);
  });

  it("s1-revoke-by-host-ok: host revoking stamps revoked_at and audits", async () => {
    stubAdmin({ session: { id: SESSION_ID, host_id: HOST } });
    const res = await (revokeSessionCoHost as any)({
      data: grantInput,
      context: { userId: HOST },
    });
    expect(res).toEqual({ success: true, sessionId: SESSION_ID, targetUserId: TARGET });

    expect(updates).toHaveLength(1);
    expect(typeof updates[0].patch.revoked_at).toBe("string");
    expect(updates[0].steps).toContainEqual(["session_id", SESSION_ID]);
    expect(updates[0].steps).toContainEqual(["user_id", TARGET]);
    expect(updates[0].steps).toContainEqual(["revoked_at", null]);

    expect(auditInserts).toHaveLength(1);
    expect(auditInserts[0]).toMatchObject({
      actor_id: HOST,
      action: "revoke_session_co_host",
    });

    // Folded in: non-host revoke is forbidden and writes nothing…
    await expect(
      (revokeSessionCoHost as any)({ data: grantInput, context: { userId: STRANGER } }),
    ).rejects.toThrow("FORBIDDEN: Only the session host can revoke co-host permissions.");
    // …and an audit failure aborts with a throw instead of success.
    stubAdmin({
      session: { id: SESSION_ID, host_id: HOST },
      auditError: { message: "audit sink down" },
    });
    await expect(
      (revokeSessionCoHost as any)({ data: grantInput, context: { userId: HOST } }),
    ).rejects.toThrow("audit sink down");
  });

  it("s1-cohost-checkin-allowed: an active co-host can scan/check-in a participant", async () => {
    stubAdminSession();
    const caller = stubCaller({ cohostRow: ACTIVE_COHOST_ROW });
    // D1 challenge authority: the mutating scan REQUIRES a live credential
    // (c=challenge id, n=nonce). A bare UUID is refused by design — it proves
    // nothing about the player standing in front of the scanner.
    const CHALLENGE_ID = "88888888-8888-4888-8888-888888888888";
    const NONCE = "abcdef0123456789abcdef0123456789";
    const payload = `ilwir://attend/${SESSION_ID}/${PARTICIPANT_ID}?c=${CHALLENGE_ID}&n=${NONCE}`;

    expect(
      await isAuthorizedScanner({ id: SESSION_ID, host_id: HOST }, COHOST, caller),
    ).toBe(true);

    const res = await (scanAttendance as any)({
      data: { session_id: SESSION_ID, payload },
      context: { supabase: caller, userId: COHOST },
    });
    expect(res.ok).toBe(true);
    expect(res.already).toBe(false);
    expect(res.participant?.id ?? res.participant).toBeTruthy();
    expect(caller.audits).toHaveLength(1);
    expect(caller.audits[0]).toMatchObject({
      session_id: SESSION_ID,
      scanner_id: COHOST,
      reason: "ok",
    });
  });

  it("s1-revoked-cohost-checkin-denied: a revoked co-host is denied the check-in scan", async () => {
    stubAdminSession();
    const caller = stubCaller({ cohostRow: null });
    const payload = `ilwir://attend/${SESSION_ID}/${PARTICIPANT_ID}`;

    expect(
      await isAuthorizedScanner({ id: SESSION_ID, host_id: HOST }, COHOST, caller),
    ).toBe(false);

    await expect(
      (scanAttendance as any)({
        data: { session_id: SESSION_ID, payload },
        context: { supabase: caller, userId: COHOST },
      }),
    ).rejects.toThrow("Not the host");
    expect(caller.audits).toHaveLength(1);
    expect(caller.audits[0]).toMatchObject({
      session_id: SESSION_ID,
      scanner_id: COHOST,
      reason: "not_host",
    });
  });

  it("s1-cohost-forbidden-actions: co-hosts cannot issue refunds or delete sessions", () => {
    // Allowlist truth: check-in is permitted…
    expect(coHostCan("check_in")).toBe(true);
    // …money, destruction, ownership and payout powers are not.
    for (const action of [
      "issue_refund",
      "delete_session",
      "transfer_ownership",
      "change_payment_recipient",
    ]) {
      expect(coHostCan(action)).toBe(false);
    }
    // Fail-closed on unknowns too.
    expect(coHostCan("grant_session_co_host")).toBe(false);
    expect(coHostCan(null)).toBe(false);

    // Source pins: scan gates delegate to the shared helper, while the
    // grant/revoke boundaries stay host-only.
    const attendanceSrc = readFileSync(resolve(process.cwd(), "src/lib/attendance.functions.ts"), "utf8");
    expect(attendanceSrc).toContain("isAuthorizedScanner");
    expect(attendanceSrc).toContain('coHostCan("check_in")');
    const sessionsSrc = readFileSync(resolve(process.cwd(), "src/lib/sessions.functions.ts"), "utf8");
    expect(sessionsSrc).toContain(
      "FORBIDDEN: Only the session host can grant co-host permissions.",
    );
    expect(sessionsSrc).toContain(
      "FORBIDDEN: Only the session host can revoke co-host permissions.",
    );
  });
});
