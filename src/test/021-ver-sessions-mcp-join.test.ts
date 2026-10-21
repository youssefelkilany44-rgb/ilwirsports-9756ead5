// 021 T060 / FR-047 (SES-FR-05 MCP leg; PIP 03:S2.1 "do not add direct inserts"). Runs the real
// join_session_with_confirmation handler. Only the Supabase client factory is replaced, by a recorder, so every table
// write and every RPC call the handler makes is observable. The handler's own lifecycle pre-check is exercised too.
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ client: undefined as any }));
vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return { ...actual, supabaseForUser: () => state.client };
});

import tool from "@/lib/mcp/tools/join-session-with-confirmation";

const USER = "00000000-0000-4000-8000-0000000000a2";
const HOST = "00000000-0000-4000-8000-0000000000a1";
const SESSION = "00000000-0000-4000-8000-0000000000c1";
const ctx = { isAuthenticated: () => true, getUserId: () => USER, getToken: () => "token" } as any;
const run = (args: { session_id: string; confirm: boolean }) => (tool as any).handler(args, ctx);

type Op = { table: string; op: string };
let log: Op[];
let rpcCalls: Array<{ name: string; args: unknown }>;

function makeClient(opts: {
  session?: Record<string, unknown> | null;
  participants?: Array<{ user_id: string; status: string }>;
  rpcData?: unknown;
  rpcError?: { message: string } | null;
}) {
  const session = opts.session === undefined ? openSession() : opts.session;
  return {
    from(table: string) {
      const builder: any = {
        select: () => (log.push({ table, op: "select" }), builder),
        eq: () => (log.push({ table, op: "eq" }), builder),
        insert: () => (log.push({ table, op: "insert" }), builder),
        update: () => (log.push({ table, op: "update" }), builder),
        upsert: () => (log.push({ table, op: "upsert" }), builder),
        delete: () => (log.push({ table, op: "delete" }), builder),
        maybeSingle: async () => {
          log.push({ table, op: "maybeSingle" });
          return { data: table === "sessions" ? session : null, error: null };
        },
        then: (resolve: (v: unknown) => unknown) =>
          resolve({ data: table === "session_participants" ? opts.participants ?? [] : [], error: null }),
      };
      return builder;
    },
    rpc(name: string, args: unknown) {
      rpcCalls.push({ name, args });
      return Promise.resolve({ data: opts.rpcData ?? null, error: opts.rpcError ?? null });
    },
  };
}

function openSession(over: Record<string, unknown> = {}) {
  return {
    id: SESSION,
    slug: "sat-night",
    title: "Saturday night",
    start_at: new Date(Date.now() + 86_400_000).toISOString(),
    end_at: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    venue_name: "Court 1",
    fee_cents: 0,
    currency: "MYR",
    capacity: 2,
    status: "scheduled",
    host_id: HOST,
    joins_locked: false,
    gender: "any",
    ...over,
  };
}

const writes = () => log.filter((e) => e.table === "session_participants" && ["insert", "update", "upsert", "delete"].includes(e.op));

beforeEach(() => {
  log = [];
  rpcCalls = [];
});

describe("VER sessions T060 — MCP join path (SES-FR-05, S2.1)", () => {
  it("a confirmed join goes through the canonical RPC only, and the tool never writes a participant row itself", async () => {
    state.client = makeClient({ rpcData: "joined" });
    const result = await run({ session_id: SESSION, confirm: true });
    expect(result.structuredContent).toMatchObject({ ok: true, joined: true, status: "joined" });
    expect(rpcCalls).toEqual([{ name: "join_session", args: { _session_id: SESSION } }]);
    expect(writes()).toEqual([]);
  });

  it("a cancelled or ended session is refused by the tool's own lifecycle pre-check before any join RPC is called", async () => {
    state.client = makeClient({ session: openSession({ status: "cancelled" }), rpcData: "joined" });
    const result = await run({ session_id: SESSION, confirm: true });
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("session_closed");
    expect(rpcCalls).toHaveLength(0);
    expect(writes()).toEqual([]);
  });

  it("an RPC refusal maps to a player-facing code: locked, kicked, closed, or join_failed for anything else", async () => {
    const cases: Array<[string, string]> = [
      ["Joins are locked for this session", "joins_locked"],
      ["You were removed from this session", "kicked"],
      ["This session is closed or has ended", "session_closed"],
      ["unexpected database failure", "join_failed"],
    ];
    for (const [message, code] of cases) {
      log = [];
      rpcCalls = [];
      state.client = makeClient({ rpcError: { message } });
      const result = await run({ session_id: SESSION, confirm: true });
      expect(result.structuredContent.error.code, message).toBe(code);
      expect(writes(), message).toEqual([]);
    }
  });

  it("a waitlisted result is reported as waitlisted and never as joined", async () => {
    state.client = makeClient({ rpcData: "waitlist" });
    const result = await run({ session_id: SESSION, confirm: true });
    expect(result.structuredContent).toMatchObject({ ok: true, joined: false, waitlisted: true, status: "waitlist" });
  });

  it("a preview of a full session warns that the player may be waitlisted and never calls the join RPC", async () => {
    state.client = makeClient({
      participants: [
        { user_id: HOST, status: "joined" },
        { user_id: "00000000-0000-4000-8000-0000000000a9", status: "attended" },
      ],
    });
    const result = await run({ session_id: SESSION, confirm: false });
    expect(result.structuredContent.warnings).toContain("No seats currently available — you may be waitlisted.");
    expect(rpcCalls).toHaveLength(0);
  });

  it("a kicked player's preview is refused, and a player already seated is told so without a second join", async () => {
    state.client = makeClient({ participants: [{ user_id: USER, status: "kicked" }] });
    const kicked = await run({ session_id: SESSION, confirm: false });
    expect(kicked.structuredContent.error.code).toBe("kicked");
    state.client = makeClient({ participants: [{ user_id: USER, status: "joined" }] });
    const seated = await run({ session_id: SESSION, confirm: false });
    expect(seated.structuredContent).toMatchObject({ already_joined: true, status: "joined" });
    expect(rpcCalls).toHaveLength(0);
  });
});
