import { beforeEach, describe, expect, it, vi } from "vitest";

const HOST = "00000000-0000-4000-8000-000000000010";
const USER = "00000000-0000-4000-8000-000000000030";
const SESSION = "00000000-0000-4000-8000-000000000001";
let actor = USER;
let signedIn = true;
let participants: Array<{ user_id: string; status: string }> = [
  { user_id: HOST, status: "joined" },
];
let session: Record<string, unknown> = {};
let rpcStatus: string | null = "joined";
let rpcError: { message: string } | null = null;
const rpc = vi.fn();
const from = vi.fn();
type QueryStub = {
  select: () => QueryStub;
  eq: () => QueryStub;
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: null }>;
  then: (resolve: (value: unknown) => unknown) => Promise<unknown>;
};
type TestTool = {
  handler: (
    input: { session_id: string; confirm: boolean },
    ctx: { isAuthenticated: () => boolean; getUserId: () => string; getToken: () => string },
  ) => Promise<{
    structuredContent: Record<string, unknown> & {
      preview?: boolean;
      warnings?: string[];
      error?: { code: string };
    };
  }>;
};

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  supabaseForUser: () => ({ from, rpc }),
  errorResult: (message: string, code: string) => ({
    structuredContent: { error: { message, code } },
    isError: true,
  }),
  jsonResult: (payload: unknown) => ({ structuredContent: payload }),
}));

beforeEach(() => {
  actor = USER;
  signedIn = true;
  participants = [{ user_id: HOST, status: "joined" }];
  session = {
    id: SESSION,
    title: "Futsal",
    host_id: HOST,
    status: "scheduled",
    capacity: 1,
    start_at: new Date(Date.now() + 86_400_000).toISOString(),
    end_at: new Date(Date.now() + 90_000_000).toISOString(),
    venue_name: "Court",
    fee_cents: 0,
    currency: "MYR",
    joins_locked: false,
  };
  rpcStatus = "joined";
  rpcError = null;
  rpc.mockReset();
  rpc.mockImplementation(async () => ({ data: rpcStatus, error: rpcError }));
  from.mockReset();
  from.mockImplementation((table: string) => {
    const query: QueryStub = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: table === "sessions" ? session : null, error: null }),
      then: (resolve: (x: unknown) => unknown) =>
        Promise.resolve({ data: participants, error: null }).then(resolve),
    };
    return query;
  });
});

async function invoke(confirm: boolean) {
  const { default: tool } = await import("@/lib/mcp/tools/join-session-with-confirmation");
  return (tool as unknown as TestTool).handler(
    { session_id: SESSION, confirm },
    {
      isAuthenticated: () => signedIn,
      getUserId: () => actor,
      getToken: () => "fake-test-token",
    },
  );
}

describe("MCP join preview/confirmation contract", () => {
  it("reports a full session as a waitlist possibility without any write", async () => {
    const result = await invoke(false);
    expect(result.structuredContent.preview).toBe(true);
    expect(result.structuredContent.warnings).toContain(
      "No seats currently available — you may be waitlisted.",
    );
    expect(rpc).not.toHaveBeenCalled();
  });

  it("lets the authoritative RPC waitlist a confirmed caller even when the preview would say full", async () => {
    rpcStatus = "waitlist";
    const result = await invoke(true);
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("join_session", { _session_id: SESSION });
    expect(result.structuredContent).toMatchObject({
      ok: true,
      joined: false,
      waitlisted: true,
      status: "waitlist",
    });
    expect(from).not.toHaveBeenCalledWith("session_participants");
  });

  it("returns joined only after the canonical RPC admits a seat", async () => {
    const result = await invoke(true);
    expect(result.structuredContent).toMatchObject({ ok: true, joined: true, status: "joined" });
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("preserves existing waitlist status on preview and denies a kicked caller", async () => {
    participants.push({ user_id: USER, status: "waitlist" });
    expect((await invoke(false)).structuredContent).toMatchObject({
      already_joined: true,
      status: "waitlist",
    });
    expect(rpc).not.toHaveBeenCalled();
    participants[1].status = "kicked";
    expect((await invoke(false)).structuredContent.error?.code).toBe("kicked");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed if the session closes between preview and confirmation", async () => {
    rpcError = { message: "Session is closed or has ended" };
    const result = await invoke(true);
    expect(result.structuredContent.error?.code).toBe("session_closed");
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("never calls the join RPC for an unauthenticated actor", async () => {
    signedIn = false;
    expect((await invoke(true)).structuredContent.error?.code).toBe("unauthenticated");
    expect(rpc).not.toHaveBeenCalled();
  });
});
