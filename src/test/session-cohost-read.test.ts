import { describe, it, expect, vi, beforeEach } from "vitest";

// Read-model tests for the co-host picker/list. The core takes an injected
// admin client, so these run against a mock table router (no service role).

const HOST = "11111111-1111-4111-8111-111111111111";
const STRANGER = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const CO = "44444444-4444-4444-8444-444444444444";
const PLAYER_A = "55555555-5555-4555-8555-555555555555";
const PLAYER_B = "66666666-6666-4666-8666-666666666666";

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: { server: <T>(fn: T) => fn },
}));

import { listSessionCoHostsCore } from "@/lib/session-cohosts.functions";

type Row = Record<string, unknown>;
type Tables = {
  session?: Row | null;
  coRows?: Row[];
  partRows?: Row[];
  profiles?: Row[];
};

type AdminClientArg = Parameters<typeof listSessionCoHostsCore>[0];

function mockAdmin(t: Tables): {
  admin: AdminClientArg;
  calls: Array<{ table: string; op: string; args: unknown[] }>;
} {
  const calls: Array<{ table: string; op: string; args: unknown[] }> = [];
  const from = (table: string) => {
    const chain: Record<string, unknown> = {
      _table: table,
      select: (...args: unknown[]) => {
        calls.push({ table, op: "select", args });
        return chain;
      },
      eq: (...args: unknown[]) => {
        calls.push({ table, op: "eq", args });
        return chain;
      },
      in: (...args: unknown[]) => {
        calls.push({ table, op: "in", args });
        return chain;
      },
      is: (...args: unknown[]) => {
        calls.push({ table, op: "is", args });
        return chain;
      },
      maybeSingle: () => Promise.resolve({ data: t.session ?? null, error: null }),
      then: (resolve: (v: { data: unknown; error: null }) => unknown) => {
        const data =
          table === "session_co_hosts"
            ? (t.coRows ?? [])
            : table === "session_participants"
              ? (t.partRows ?? [])
              : table === "profiles"
                ? (t.profiles ?? [])
                : [];
        return Promise.resolve({ data, error: null }).then(resolve);
      },
    };
    return chain;
  };
  return { admin: { from } as unknown as AdminClientArg, calls };
}

const baseSession = { id: SESSION_ID, host_id: HOST };

describe("SB-C — listSessionCoHostsCore (host-only read model)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sb-c-read-host-ok: returns active co-hosts and joined/attended candidates, excluding host and co-hosts", async () => {
    const { admin } = mockAdmin({
      session: baseSession,
      coRows: [{ user_id: CO }],
      partRows: [{ user_id: PLAYER_A }, { user_id: CO }, { user_id: HOST }, { user_id: PLAYER_B }],
      profiles: [
        { id: CO, display_name: "Co Host", avatar_url: "https://x/a.png" },
        { id: PLAYER_A, display_name: "Ali", avatar_url: null },
        { id: PLAYER_B, display_name: "Bina", avatar_url: null },
      ],
    });
    const res = await listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: HOST });
    expect(res.coHosts.map((p) => p.user_id)).toEqual([CO]);
    expect(res.coHosts[0].display_name).toBe("Co Host");
    expect(res.candidates.map((p) => p.user_id).sort()).toEqual([PLAYER_A, PLAYER_B].sort());
    expect(res.candidates.some((p) => p.user_id === HOST)).toBe(false);
    expect(res.candidates.some((p) => p.user_id === CO)).toBe(false);
  });

  it("sb-c-read-no-pii: payload carries only user_id, display_name, avatar_url", async () => {
    const { admin } = mockAdmin({
      session: baseSession,
      coRows: [{ user_id: CO }],
      partRows: [{ user_id: PLAYER_A }],
      profiles: [
        { id: CO, display_name: "Co", avatar_url: null, email: "leak@x.com", phone: "+60123" },
        { id: PLAYER_A, display_name: "Ali", avatar_url: null, email: "a@x.com" },
      ],
    });
    const res = await listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: HOST });
    const json = JSON.stringify(res);
    expect(json).not.toContain("leak@x.com");
    expect(json).not.toContain("a@x.com");
    expect(json).not.toContain("+60123");
    for (const p of [...res.coHosts, ...res.candidates]) {
      expect(Object.keys(p).sort()).toEqual(["avatar_url", "display_name", "user_id"]);
    }
  });

  it("sb-c-read-nonhost-forbidden: a stranger gets FORBIDDEN, never a silent empty list", async () => {
    const { admin } = mockAdmin({ session: baseSession, coRows: [{ user_id: CO }] });
    await expect(
      listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: STRANGER }),
    ).rejects.toThrow("FORBIDDEN: Only the session host can manage co-hosts.");
  });

  it("sb-c-read-cohost-forbidden: an active co-host cannot read the host-only list", async () => {
    const { admin } = mockAdmin({ session: baseSession, coRows: [{ user_id: CO }] });
    await expect(
      listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: CO }),
    ).rejects.toThrow(/FORBIDDEN/);
  });

  it("sb-c-read-empty: no co-hosts and no candidates returns empty arrays", async () => {
    const { admin } = mockAdmin({ session: baseSession, coRows: [], partRows: [] });
    const res = await listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: HOST });
    expect(res).toEqual({ coHosts: [], candidates: [] });
  });

  it("sb-c-read-signin: an empty caller id is rejected before any query", async () => {
    const { admin, calls } = mockAdmin({ session: baseSession });
    await expect(
      listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: "" }),
    ).rejects.toThrow("Sign in required");
    expect(calls).toHaveLength(0);
  });

  it("sb-c-read-revoked-excluded: the co-host query filters revoked_at IS NULL", async () => {
    const { admin, calls } = mockAdmin({ session: baseSession, coRows: [], partRows: [] });
    await listSessionCoHostsCore(admin, { sessionId: SESSION_ID }, { userId: HOST });
    const isCalls = calls.filter((c) => c.op === "is");
    expect(isCalls).toEqual([{ table: "session_co_hosts", op: "is", args: ["revoked_at", null] }]);
  });
});
