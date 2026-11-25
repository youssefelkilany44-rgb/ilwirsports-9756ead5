// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineMcp } from "@lovable.dev/mcp-js";
import { createTanStackMcpHandler } from "@lovable.dev/mcp-js/stacks/tanstack";
import roster from "@/lib/mcp/tools/host-get-roster";
import { hostRosterSchema } from "@/lib/mcp/host-roster-contracts.server";
import { hostReadErrorSchema } from "@/lib/mcp/host-read-contracts.server";
import { HOST_NOT_ON_ROSTER_NOTE } from "@/lib/session-host-roster";

const service = vi.hoisted(() => ({ roster: vi.fn() }));
vi.mock("@/lib/session-host-ops.server", () => ({ hostGetRoster: service.roster }));

const SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff1";
const OTHER_SESSION = "ffffffff-ffff-4fff-8fff-fffffffffff2";
const PRIVATE = "PRIVATE_BACKEND_OR_CONTACT_DETAIL";
const valid = {
  session_id: SESSION,
  title: "Friday Futsal",
  host_plays: true,
  host_on_roster: true,
  host_note: null,
  share_link: `https://ilwirsports.app/sessions/${SESSION}`,
  capacity: 14,
  joined_count: 1,
  waitlist_count: 1,
  players: [
    { display_name: "Host", handle: "host", status: "attended", is_host: true },
    { display_name: null, handle: null, status: "waitlist", is_host: false },
  ],
};

// The companion suite runs the real canonical service and authority guard.
// This deliberately unauthenticated fixture isolates the installed SDK's
// actual tools/list, output schema and tools/call serialization behavior.
const route = createTanStackMcpHandler(
  defineMcp({
    name: "ilwir-host-roster-output-contract-test",
    title: "Host roster output contract test",
    version: "1.0.0",
    metrics: false,
    instructions: "Isolated protocol checks; no real accounts or writes.",
    tools: [roster],
  }),
  { resourcePath: "/mcp" },
);

interface JsonSchema {
  type?: string;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  enum?: string[];
  maxItems?: number;
}
interface RpcResult {
  result?: {
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    tools?: Array<{ name: string; outputSchema?: JsonSchema }>;
  };
  error?: unknown;
}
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
  expect(response.status, raw.slice(0, 400)).toBe(200);
  const payload =
    raw.startsWith("event:") || raw.startsWith("data:")
      ? raw
          .split("\n")
          .find((line) => line.startsWith("data:"))
          ?.slice(5)
          .trim()
      : raw;
  expect(payload).toBeTruthy();
  return JSON.parse(payload ?? "null");
}
const callRoster = () =>
  invoke("tools/call", { name: "host_get_roster", arguments: { session_id: SESSION } });
function expectUnavailable(body: RpcResult, code: string) {
  expect(body.error).toBeUndefined();
  expect(body.result?.isError).toBe(true);
  expect(hostReadErrorSchema.parse(body.result?.structuredContent?.error).code).toBe(code);
  expect(Object.keys(body.result?.structuredContent ?? {})).toEqual(["error"]);
  expect(JSON.stringify(body)).not.toContain(PRIVATE);
}
beforeEach(() => {
  vi.resetAllMocks();
  service.roster.mockResolvedValue({ ok: true, data: valid });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(PRIVATE);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(PRIVATE);
  vi.restoreAllMocks();
});

describe("installed SDK roster output contract", () => {
  it("advertises a required concrete roster object with bounded strict players", async () => {
    const body = await invoke("tools/list", {});
    expect(body.error).toBeUndefined();
    expect(body.result?.tools).toHaveLength(1);
    const tool = body.result?.tools?.[0];
    expect(tool?.name).toBe("host_get_roster");
    expect(tool?.outputSchema?.required).toEqual(["roster"]);
    const shape = tool?.outputSchema?.properties?.roster;
    expect(shape?.type).toBe("object");
    expect(shape?.additionalProperties).toBe(false);
    expect(shape?.required).toEqual(
      expect.arrayContaining([
        "session_id",
        "title",
        "host_plays",
        "host_on_roster",
        "host_note",
        "share_link",
        "capacity",
        "joined_count",
        "waitlist_count",
        "players",
      ]),
    );
    expect(shape?.properties?.players?.maxItems).toBe(1000);
    expect(shape?.properties?.players?.items?.additionalProperties).toBe(false);
    expect(shape?.properties?.players?.items?.properties?.status?.enum).toEqual([
      "joined",
      "attended",
      "waitlist",
    ]);
  });
  it("serializes a genuine typed roster with nullable names through the actual SDK", async () => {
    const body = await callRoster();
    expect(body.error).toBeUndefined();
    expect(body.result?.isError).not.toBe(true);
    expect(hostRosterSchema.parse(body.result?.structuredContent?.roster)).toEqual(valid);
    expect(service.roster).toHaveBeenCalledWith(expect.anything(), { session_id: SESSION });
  });
  it("accepts a verified empty roster while preserving the absent-host note", async () => {
    service.roster.mockResolvedValue({
      ok: true,
      data: {
        ...valid,
        host_on_roster: false,
        host_note: HOST_NOT_ON_ROSTER_NOTE,
        joined_count: 0,
        waitlist_count: 0,
        players: [],
      },
    });
    const body = await callRoster();
    expect(body.result?.isError).not.toBe(true);
    expect(hostRosterSchema.parse(body.result?.structuredContent?.roster)).toMatchObject({
      players: [],
      joined_count: 0,
      waitlist_count: 0,
      host_note: HOST_NOT_ON_ROSTER_NOTE,
    });
  });
  it.each(["unauthenticated", "forbidden", "read_failed", "read_incomplete"])(
    "preserves a sanitized typed %s error without success data",
    async (code) => {
      service.roster.mockResolvedValue({ ok: false, code, message: PRIVATE });
      expectUnavailable(await callRoster(), code);
    },
  );
  it.each([
    ["contradictory count", { ...valid, joined_count: 0 }],
    ["truthy host flag", { ...valid, host_plays: "true" }],
    ["missing players", { ...valid, players: undefined }],
    ["another session", { ...valid, session_id: OTHER_SESSION }],
    ["private top-level field", { ...valid, phone: PRIVATE }],
    [
      "private nested field",
      { ...valid, players: [{ ...valid.players[0], email: PRIVATE }, valid.players[1]] },
    ],
    [
      "unknown status",
      { ...valid, players: [{ ...valid.players[0], status: "paid" }, valid.players[1]] },
    ],
    ["foreign link", { ...valid, share_link: "https://outside.invalid/join/friday-futsal" }],
  ])("refuses %s before SDK success serialization", async (_label, payload) => {
    service.roster.mockResolvedValue({ ok: true, data: payload });
    expectUnavailable(await callRoster(), "read_incomplete");
  });
  it("sanitizes an unexpected backend exception in responses and logs", async () => {
    service.roster.mockRejectedValue(new Error(PRIVATE));
    expectUnavailable(await callRoster(), "read_failed");
  });
});
