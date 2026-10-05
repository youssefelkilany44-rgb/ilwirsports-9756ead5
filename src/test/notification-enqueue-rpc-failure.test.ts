import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  auditRows: [] as Array<{ table: string; payload: Record<string, unknown> }>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: state.rpc,
    from: (table: string) => ({
      insert: async (payload: Record<string, unknown>) => {
        state.auditRows.push({ table, payload });
        return { data: null, error: null };
      },
    }),
  },
}));

vi.mock("@/lib/fcm.server", () => ({
  fcmConfigStatus: () => ({ serviceAccount: false, projectId: null }),
  sendFcmMessage: vi.fn(),
}));

vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: vi.fn(),
}));

vi.mock("@/lib/notification-events", () => ({
  getEventByName: vi.fn(),
}));

import { enqueueNotification } from "@/lib/notify.server";

const args = {
  userId: "host-1",
  category: "host_op" as const,
  type: "session_joined",
  title: "New player joined",
  body: "Session title",
  link: "/sessions/session-1",
  dedupKey: "session_joined:session-1:player-1",
};

beforeEach(() => {
  state.rpc.mockReset();
  state.auditRows.length = 0;
});

describe("enqueueNotification RPC failure boundary", () => {
  it("records an RPC error without leaking notification copy", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "permission denied" } });

    await expect(enqueueNotification(args)).resolves.toEqual({
      sent: false,
      reason: "rpc_error:permission denied",
    });

    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]).toMatchObject({
      table: "client_errors",
      payload: {
        source: "notify",
        message: "[enqueue_rpc] permission denied",
        // client_errors has `context` (jsonb). The old `metadata` key named a
        // column that does not exist, so every failure row was rejected (F-011).
        context: {
          userId: "host-1",
          category: "host_op",
          type: "session_joined",
          dedupKey: "session_joined:session-1:player-1",
        },
      },
    });
    expect(JSON.stringify(state.auditRows[0])).not.toContain("Session title");
  });

  it("records an unexpected RPC exception and preserves the caller contract", async () => {
    state.rpc.mockRejectedValue(new Error("network timeout"));

    await expect(enqueueNotification(args)).resolves.toEqual({
      sent: false,
      reason: "rpc_exception:network timeout",
    });

    expect(state.auditRows[0]).toMatchObject({
      table: "client_errors",
      payload: { message: "[enqueue_rpc] network timeout" },
    });
  });
});
