/**
 * 022 T293 / spec 007 T032 (contract C5) — running each participant action
 * twice must be a no-op the second time.
 *
 * What is REAL here:
 *  - the shipped handlers in src/lib/host-ops.functions.ts, executed through
 *    their real `.handler(...)` bodies (only the framework wrapper is mocked);
 *  - the real guard order: assertHost → read row → write → audit.
 *
 * What is STUBBED (stated so the evidence class stays honest):
 *  - an in-memory table fake replaces Postgres, so RLS, triggers and the
 *    release/promotion transaction are not exercised. That service RPC is
 *    simulated only for the host-removal idempotency contract.
 *
 * Evidence class: LOCAL_TESTED (fake client). Not LIVE_DB_PROVEN.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- the fake client mirrors
   Supabase's chainable builder; typing every intermediate would test the fake,
   not the handler. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  type Row = Record<string, any>;
  const state = {
    sessions: [] as Row[],
    session_participants: [] as Row[],
    attendance_audit_log: [] as Row[],
    participant_payments: [] as Row[],
    payment_refund_events: [] as Row[],
  };

  function client() {
    const api: any = {
      from(table: keyof typeof state) {
        return {
          select(_cols?: string, opts?: { count?: string; head?: boolean }) {
            const filters: Array<[string, any]> = [];
            const b: any = {
              eq(c: string, v: any) {
                filters.push([c, v]);
                return b;
              },
              order() {
                return b;
              },
              limit() {
                return b;
              },
              maybeSingle() {
                const rows = state[table].filter((r) => filters.every(([c, v]) => r[c] === v));
                return Promise.resolve({ data: rows[0] ?? null, error: null });
              },
              then(res: any, rej: any) {
                const rows = state[table].filter((r) => filters.every(([c, v]) => r[c] === v));
                const payload = opts?.count
                  ? { count: rows.length, data: null, error: null }
                  : { data: rows, error: null };
                return Promise.resolve(payload).then(res, rej);
              },
            };
            return b;
          },
          insert(row: Row | Row[]) {
            const rows = Array.isArray(row) ? row : [row];
            for (const r of rows) {
              state[table].push({ id: r.id ?? `row-${state[table].length + 1}`, ...r });
            }
            return Promise.resolve({ data: null, error: null });
          },
          update(patch: Row) {
            const filters: Array<[string, any]> = [];
            const b: any = {
              eq(c: string, v: any) {
                filters.push([c, v]);
                for (const r of state[table]) {
                  if (filters.every(([fc, fv]) => r[fc] === fv)) Object.assign(r, patch);
                }
                return b;
              },
              then(res: any, rej: any) {
                return Promise.resolve({ data: null, error: null }).then(res, rej);
              },
            };
            return b;
          },
        };
      },
      async rpc(name: string, args: Record<string, any>) {
        if (name === "release_session_participant_and_promote_waitlist") {
          const row = state.session_participants.find(
            (r) => r.session_id === args.p_session_id && r.user_id === args.p_user_id,
          );
          if (!row) return { data: { updated: false, status: null, promoted_user_id: null }, error: null };
          const previous_status = row.status;
          if (args.p_action === "host_kick" && row.status === "joined") row.status = "kicked";
          return {
            data: {
              updated: row.status === "kicked" && previous_status !== "kicked",
              previous_status,
              status: row.status,
              promoted_user_id: null,
            },
            error: null,
          };
        }
        return Promise.resolve({
          data: null,
          error: { code: "PGRST202", message: "function not found (preview env)" },
        });
      },
    };
    return api;
  }

  return { state, client };
});

vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => {
    const api: any = {};
    api.server = (fn: any) => {
      api.__fn = fn;
      return api;
    };
    api.client = () => api;
    api.inputValidator = () => api;
    api.middleware = () => api;
    return api;
  },
  createServerFn: () => {
    const api: any = {};
    api.middleware = () => api;
    api.inputValidator = () => api;
    api.handler = (fn: any) => {
      api.__handler = fn;
      return api;
    };
    return api;
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: h.client(),
}));

vi.mock("@/lib/payment-rpc", () => ({
  recordRefundLedgerRow: async (_sb: unknown, row: any) => {
    h.state.payment_refund_events.push({
      payment_id: row.payment_id,
      action: row.action,
      note: row.note,
    });
  },
}));

import {
  issueManualRefund,
  markParticipantAttended,
  markParticipantNoShow,
  removeParticipant,
} from "@/lib/host-ops.functions";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const PLAYER = "33333333-3333-4333-8333-333333333333";
const PARTICIPANT_ID = "44444444-4444-4444-8444-444444444444";
const PAYMENT_ID = "55555555-5555-4555-8555-555555555555";

const call = (fn: any, data: Record<string, unknown>) =>
  fn.__handler({ data, context: { supabase: h.client(), userId: HOST } });

beforeEach(() => {
  h.state.sessions.length = 0;
  h.state.session_participants.length = 0;
  h.state.attendance_audit_log.length = 0;
  h.state.participant_payments.length = 0;
  h.state.payment_refund_events.length = 0;

  h.state.sessions.push({ id: SESSION_ID, host_id: HOST });
  h.state.session_participants.push({
    id: PARTICIPANT_ID,
    session_id: SESSION_ID,
    user_id: PLAYER,
    status: "joined",
  });
  h.state.participant_payments.push({
    id: PAYMENT_ID,
    session_id: SESSION_ID,
    user_id: PLAYER,
    status: "approved",
    amount_cents: 5000,
    created_at: "2026-10-28T00:00:00Z",
  });
});

describe("each action twice — the second is a no-op", () => {
  it("attend: records once, then reports alreadyAttended", async () => {
    const first = await call(markParticipantAttended, {
      sessionId: SESSION_ID,
      userId: PLAYER,
      note: "QR failed",
    });
    const second = await call(markParticipantAttended, {
      sessionId: SESSION_ID,
      userId: PLAYER,
      note: "QR failed",
    });

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true, alreadyAttended: true });
    expect(h.state.attendance_audit_log).toHaveLength(1);
    expect(h.state.session_participants[0].status).toBe("attended");
  });

  it("no-show: records one audit row, then reports alreadyRecorded", async () => {
    const first = await call(markParticipantNoShow, { sessionId: SESSION_ID, userId: PLAYER });
    const second = await call(markParticipantNoShow, { sessionId: SESSION_ID, userId: PLAYER });

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true, alreadyRecorded: true });
    expect(h.state.attendance_audit_log).toHaveLength(1);
  });

  it("refund: records one ledger row, then reports alreadyIssued", async () => {
    const first = await call(issueManualRefund, {
      sessionId: SESSION_ID,
      userId: PLAYER,
      reason: "Player double-paid",
    });
    const second = await call(issueManualRefund, {
      sessionId: SESSION_ID,
      userId: PLAYER,
      reason: "Player double-paid",
    });

    expect(first).toEqual({ ok: true, promotedUserId: null });
    expect(second).toEqual({ ok: true, alreadyIssued: true });
    expect(h.state.payment_refund_events).toHaveLength(1);
    expect(h.state.participant_payments[0].status).toBe("refund_requested");
  });

  it("remove: kicks once, then reports alreadyRemoved without a second audit row", async () => {
    const first = await call(removeParticipant, {
      session_id: SESSION_ID,
      participant_id: PARTICIPANT_ID,
    });
    const second = await call(removeParticipant, {
      session_id: SESSION_ID,
      participant_id: PARTICIPANT_ID,
    });

    expect(first).toEqual({ ok: true, promoted: null });
    expect(second).toEqual({ ok: true, alreadyRemoved: true, promoted: null });
    expect(h.state.attendance_audit_log).toHaveLength(1);
    expect(h.state.session_participants[0].status).toBe("kicked");
  });
});

describe("the guard still refuses a non-host before any write", () => {
  it("refuses attend when the caller is not the host", async () => {
    const notHost = { ...h.client() };
    await expect(
      (markParticipantAttended as any).__handler({
        data: { sessionId: SESSION_ID, userId: PLAYER },
        context: { supabase: notHost, userId: "99999999-9999-4999-8999-999999999999" },
      }),
    ).rejects.toThrow(/Not the host/);
    expect(h.state.attendance_audit_log).toHaveLength(0);
  });
});
