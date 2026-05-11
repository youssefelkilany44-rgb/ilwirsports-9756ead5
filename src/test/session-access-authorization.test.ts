/**
 * Server-boundary authorization for session access requests.
 *
 * Mirrors the host/requester checks in `decideSessionAccessRequest` and
 * `cancelSessionAccessRequest` so we can verify them without a live DB:
 *  - Only the session host can approve or reject any request.
 *  - Only the requesting user can cancel/withdraw their own pending request.
 *  - Bypassing the UI does NOT bypass these checks.
 */
import { describe, it, expect, beforeEach } from "vitest";

type Status = "pending" | "approved" | "rejected" | "cancelled";
type Req = {
  id: string;
  session_id: string;
  user_id: string;
  status: Status;
  decided_at: string | null;
  decided_by: string | null;
};

function makeServer(opts: { hostId: string; sessionId: string; seed: Req[] }) {
  const reqs = new Map<string, Req>();
  for (const r of opts.seed) reqs.set(r.id, r);

  return {
    reqs,
    decide({
      callerId,
      requestId,
      decision,
    }: {
      callerId: string;
      requestId: string;
      decision: "approved" | "rejected";
    }) {
      const r = reqs.get(requestId);
      if (!r) throw new Error("Request not found");
      // Mirrors: host check by joining sessions.host_id
      if (r.session_id !== opts.sessionId || callerId !== opts.hostId) {
        throw new Error("Only the host can decide access requests");
      }
      r.status = decision;
      r.decided_at = new Date().toISOString();
      r.decided_by = callerId;
      return { ok: true };
    },
    cancel({
      callerId,
      sessionId,
    }: {
      callerId: string;
      sessionId: string;
    }) {
      // Mirrors: scoped update by user_id = auth.uid() AND status='pending'
      const r = Array.from(reqs.values()).find(
        (x) =>
          x.session_id === sessionId &&
          x.user_id === callerId &&
          x.status === "pending",
      );
      if (!r) {
        // No-op for non-owner or non-pending — nothing flips, mirroring RLS.
        return { ok: true, updated: 0 };
      }
      r.status = "cancelled";
      r.decided_at = new Date().toISOString();
      return { ok: true, updated: 1 };
    },
  };
}

describe("session access request authorization", () => {
  const HOST = "host-1";
  const REQUESTER = "user-1";
  const STRANGER = "user-99";
  const SESSION = "sess-1";
  let server: ReturnType<typeof makeServer>;

  beforeEach(() => {
    server = makeServer({
      hostId: HOST,
      sessionId: SESSION,
      seed: [
        {
          id: "req-1",
          session_id: SESSION,
          user_id: REQUESTER,
          status: "pending",
          decided_at: null,
          decided_by: null,
        },
      ],
    });
  });

  it("lets the host approve a pending request", () => {
    const r = server.decide({
      callerId: HOST,
      requestId: "req-1",
      decision: "approved",
    });
    expect(r.ok).toBe(true);
    expect(server.reqs.get("req-1")!.status).toBe("approved");
  });

  it("lets the host reject a pending request", () => {
    server.decide({ callerId: HOST, requestId: "req-1", decision: "rejected" });
    expect(server.reqs.get("req-1")!.status).toBe("rejected");
  });

  it("rejects approve attempts from non-host users (UI bypass)", () => {
    expect(() =>
      server.decide({
        callerId: STRANGER,
        requestId: "req-1",
        decision: "approved",
      }),
    ).toThrow(/host/i);
    expect(server.reqs.get("req-1")!.status).toBe("pending");
  });

  it("rejects reject attempts from the requester themselves", () => {
    expect(() =>
      server.decide({
        callerId: REQUESTER,
        requestId: "req-1",
        decision: "rejected",
      }),
    ).toThrow(/host/i);
    expect(server.reqs.get("req-1")!.status).toBe("pending");
  });

  it("lets the requester withdraw their own pending request", () => {
    const r = server.cancel({ callerId: REQUESTER, sessionId: SESSION });
    expect(r.updated).toBe(1);
    expect(server.reqs.get("req-1")!.status).toBe("cancelled");
  });

  it("does NOT cancel another user's request even when called directly", () => {
    server.cancel({ callerId: STRANGER, sessionId: SESSION });
    // Stranger's call must not flip the requester's row.
    expect(server.reqs.get("req-1")!.status).toBe("pending");
  });

  it("does NOT let the host cancel via the requester's endpoint", () => {
    // The cancel endpoint scopes by user_id = auth.uid(); the host is
    // not the requester, so the cancel is a no-op for them.
    server.cancel({ callerId: HOST, sessionId: SESSION });
    expect(server.reqs.get("req-1")!.status).toBe("pending");
  });

  it("ignores cancel calls once the request is no longer pending", () => {
    server.decide({ callerId: HOST, requestId: "req-1", decision: "approved" });
    const r = server.cancel({ callerId: REQUESTER, sessionId: SESSION });
    expect(r.updated).toBe(0);
    expect(server.reqs.get("req-1")!.status).toBe("approved");
  });
});
