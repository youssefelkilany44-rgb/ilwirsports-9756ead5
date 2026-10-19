import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runAskAction, type ActionContext } from "@/lib/ask-ilwir/registry.server";

const SESSION = "00000000-0000-4000-8000-000000000001";
const USER = "00000000-0000-4000-8000-000000000030";
let rpcStatus: string | null = "joined";
let rpcError: { message: string } | null = null;
const rpc = vi.fn();
const from = vi.fn();
type QueryStub = {
  select: () => QueryStub;
  eq: () => QueryStub;
  maybeSingle: () => Promise<{ data: Record<string, string>; error: null }>;
};
const context = (): ActionContext => ({
  userId: USER,
  appOrigin: "https://ilwirsports.app",
  supabase: { from, rpc } as unknown as SupabaseClient,
});

beforeEach(() => {
  rpcStatus = "joined";
  rpcError = null;
  rpc.mockReset();
  rpc.mockImplementation(async () => ({ data: rpcStatus, error: rpcError }));
  from.mockReset();
  from.mockImplementation(() => {
    const query: QueryStub = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({
        data: {
          id: SESSION,
          title: "Futsal",
          host_id: "00000000-0000-4000-8000-000000000010",
          status: "scheduled",
          visibility: "public",
        },
        error: null,
      }),
    };
    return query;
  });
});

const run = (action: string, confirm: boolean) =>
  runAskAction(action, { session_id: SESSION, confirm }, context());

describe("Ask ILWIR session actions", () => {
  it("does not touch Supabase before the join confirmation gate", async () => {
    const result = await run("join_session", false);
    expect(result.code).toBe("confirmation_required");
    expect(result.preview?.will_happen.join(" ")).toMatch(/waitlist/i);
    expect(from).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(["joined", "waitlist"])(
    "maps canonical RPC status %s without any participant upsert",
    async (status) => {
      rpcStatus = status;
      const result = await run("join_session", true);
      expect(result).toMatchObject({
        ok: true,
        code: status === "waitlist" ? "waitlisted" : "joined",
        data: { session_id: SESSION, status },
      });
      expect(rpc).toHaveBeenCalledWith("join_session", { _session_id: SESSION });
      expect(from).toHaveBeenCalledTimes(1);
    },
  );

  it("does not claim admission after a DB-level lifecycle rejection", async () => {
    rpcError = { message: "Session is closed or has ended" };
    const result = await run("join_session", true);
    expect(result).toMatchObject({ ok: false, code: "session_closed" });
  });

  it("hands leave to the session page without mutating any participant row", async () => {
    const result = await run("leave_session", true);
    expect(result).toMatchObject({
      ok: false,
      code: "continue_in_app",
      deep_link: `https://ilwirsports.app/sessions/${SESSION}`,
    });
    expect(result.message).toMatch(/No participation was changed/);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledTimes(1);
  });
});
