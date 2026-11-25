// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import share from "@/lib/mcp/tools/host-get-share-links";
import lineup from "@/lib/mcp/tools/host-get-lineup";
import {
  hostLineupSchema,
  hostReadErrorSchema,
  hostShareLinksSchema,
} from "@/lib/mcp/host-read-contracts.server";

const services = vi.hoisted(() => ({
  share: vi.fn(),
  guard: vi.fn(),
  lineup: vi.fn(),
  caller: vi.fn(),
}));
vi.mock("@/lib/session-host-ops.server", async (original) => ({
  ...(await original<typeof import("@/lib/session-host-ops.server")>()),
  hostGetShareLinks: services.share,
  requireSessionHost: services.guard,
}));
vi.mock("@/lib/lineup/lineup.server", async (original) => ({
  ...(await original<typeof import("@/lib/lineup/lineup.server")>()),
  loadSessionLineup: services.lineup,
}));
vi.mock("@/lib/mcp/tools/_admin", async (original) => ({
  ...(await original<typeof import("@/lib/mcp/tools/_admin")>()),
  supabaseForUser: services.caller,
}));
vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: vi.fn() }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: vi.fn() }));
vi.mock("@/lib/attendance/presence", () => ({ getSessionCheckinCodeCore: vi.fn() }));

const SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff1";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const PRIVATE = "PRIVATE_BACKEND_EXCEPTION";
const links = {
  session_id: SESSION,
  slug: "friday-futsal",
  visibility: "public",
  session_url: "https://ilwirsports.app/session/friday-futsal",
  join_url: "https://ilwirsports.app/join/friday-futsal",
  note: null,
};
const disabled = {
  sessionId: SESSION,
  enabled: false,
  sport: null,
  format: null,
  formation: "",
  capacity: 14,
  teamCount: 2,
  teams: [
    { index: 0, name: "Green", color: "green" },
    { index: 1, name: "Gold", color: "gold" },
  ],
  positionLimits: {},
  spots: [],
  mySpot: null,
  canEdit: true,
};
// Authorization and database evidence are exercised through real services in
// the companion suite; this file checks the actual installed SDK transport.
const route = createTanStackMcpHandler(
  defineMcp({
    name: "ilwir-host-read-output-contract-test",
    title: "Host read output contract test",
    version: "1.0.0",
    metrics: false,
    instructions: "Isolated protocol checks; no real accounts or writes.",
    tools: [share, lineup],
  }),
  { resourcePath: "/mcp" },
);
type RpcResult = {
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    tools?: Array<{
      name: string;
      outputSchema?: { required?: string[]; properties?: Record<string, unknown> };
    }>;
  };
  error?: unknown;
};
async function invoke(method: string, params: unknown): Promise<RpcResult> {
  const response = await route({
    request: new Request("https://ilwirsports.app/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  });
  const raw = await response.text();
  expect(response.status, raw.slice(0, 500)).toBe(200);
  return JSON.parse(
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
          .trim()
      : raw,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  services.caller.mockReturnValue({ testCallerClient: true });
  services.share.mockResolvedValue({ ok: true, data: links });
  services.guard.mockResolvedValue({
    ok: true,
    userId: HOST,
    asAdmin: false,
    session: { id: SESSION, host_id: HOST },
  });
  services.lineup.mockResolvedValue(disabled);
});

describe("installed SDK host read output contracts", () => {
  it("advertises required concrete success payloads", async () => {
    const body = await invoke("tools/list", {});
    expect(body.error).toBeUndefined();
    expect(body.result?.tools?.map((tool) => [tool.name, tool.outputSchema?.required])).toEqual([
      ["host_get_share_links", ["share_links"]],
      ["host_get_lineup", ["session_lineup"]],
    ]);
    expect(
      body.result?.tools?.every(
        (tool) => Object.keys(tool.outputSchema?.properties ?? {}).length === 1,
      ),
    ).toBe(true);
  });
  it("serializes public links and a genuine disabled lineup with the actual SDK", async () => {
    const shared = await invoke("tools/call", {
      name: "host_get_share_links",
      arguments: { session_id: SESSION },
    });
    const pitch = await invoke("tools/call", {
      name: "host_get_lineup",
      arguments: { session_id: SESSION },
    });
    expect(shared.error).toBeUndefined();
    expect(pitch.error).toBeUndefined();
    expect(shared.result?.isError).not.toBe(true);
    expect(pitch.result?.isError).not.toBe(true);
    expect(hostShareLinksSchema.parse(shared.result?.structuredContent?.share_links)).toEqual(
      links,
    );
    expect(hostLineupSchema.parse(pitch.result?.structuredContent?.session_lineup)).toMatchObject({
      enabled: false,
      counts: { starters_needed: 0, filled: 0, open_starting_spots: 0 },
    });
    expect(services.lineup).toHaveBeenCalledWith(expect.anything(), SESSION, HOST, undefined, {
      integrity: "mcp",
      expectedHostId: HOST,
    });
  });
  it.each(["host_get_share_links", "host_get_lineup"])(
    "preserves a typed tool error without a success payload for %s",
    async (name) => {
      const mock = name === "host_get_share_links" ? services.share : services.guard;
      mock.mockResolvedValue({ ok: false, code: "forbidden", message: PRIVATE });
      const body = await invoke("tools/call", { name, arguments: { session_id: SESSION } });
      expect(body.error).toBeUndefined();
      expect(body.result?.isError).toBe(true);
      expect(hostReadErrorSchema.parse(body.result?.structuredContent?.error).code).toBe(
        "forbidden",
      );
      expect(Object.keys(body.result?.structuredContent ?? {})).toEqual(["error"]);
      expect(JSON.stringify(body)).not.toContain(PRIVATE);
    },
  );
  it.each(["host_get_share_links", "host_get_lineup"])(
    "fails closed on malformed successful evidence from %s",
    async (name) => {
      if (name === "host_get_share_links")
        services.share.mockResolvedValue({ ok: true, data: { ...links, private_detail: PRIVATE } });
      else services.lineup.mockResolvedValue({ ...disabled, teamCount: 3 });
      const body = await invoke("tools/call", { name, arguments: { session_id: SESSION } });
      expect(body.error).toBeUndefined();
      expect(body.result?.isError).toBe(true);
      expect(hostReadErrorSchema.parse(body.result?.structuredContent?.error).code).toBe(
        "read_incomplete",
      );
      expect(JSON.stringify(body)).not.toContain(PRIVATE);
    },
  );
  it.each(["host_get_share_links", "host_get_lineup"])(
    "sanitizes unexpected exceptions from %s",
    async (name) => {
      const mock = name === "host_get_share_links" ? services.share : services.lineup;
      mock.mockRejectedValue(new Error(PRIVATE));
      const body = await invoke("tools/call", { name, arguments: { session_id: SESSION } });
      expect(body.result?.isError).toBe(true);
      expect(hostReadErrorSchema.parse(body.result?.structuredContent?.error).code).toBe(
        "read_failed",
      );
      expect(JSON.stringify(body)).not.toContain(PRIVATE);
    },
  );
});
