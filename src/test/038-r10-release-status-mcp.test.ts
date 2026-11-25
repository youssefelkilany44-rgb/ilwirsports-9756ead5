import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import * as admin from "@/lib/mcp/tools/_admin";
import * as status from "@/lib/store-release-status.server";
import releaseStatus from "@/lib/mcp/tools/store-get-release-status";
import {
  projectStoreReleaseStatus,
  releaseStatusSchema,
  type ReleaseStatusInput,
} from "@/lib/store-release-status";
import { agent5OperationsModule } from "@/lib/mcp/domains/agent5-operations";

const ctx = {
  isAuthenticated: () => true,
  getToken: () => "test-token",
  getUserId: () => "11111111-1111-4111-8111-111111111111",
} as ToolContext;
const emptyInput: ReleaseStatusInput = {};
const rpc = vi.fn();
const invoke = (input: ReleaseStatusInput = emptyInput, context: ToolContext = ctx) =>
  releaseStatus.handler(
    { expected_commit_sha: undefined, expected_source_digest: undefined, ...input },
    context,
  );
const response = projectStoreReleaseStatus({});
const read = vi.spyOn(status, "readStoreReleaseStatus");

beforeEach(() => {
  vi.clearAllMocks();
  read.mockReturnValue(response);
  vi.spyOn(admin, "supabaseForUser").mockReturnValue({ rpc } as unknown as ReturnType<
    typeof admin.supabaseForUser
  >);
  rpc.mockResolvedValue({ data: false, error: null });
});

describe("store_get_release_status authorization and typed adapter", () => {
  it("registers one read-only merchant capability for the existing store roles", () => {
    expect(agent5OperationsModule.tools).toHaveLength(1);
    expect(agent5OperationsModule.tools[0]).toMatchObject({
      tool: releaseStatus,
      audience: ["store_manager", "admin", "super_admin"],
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
    });
    expect(releaseStatus.name).toBe("store_get_release_status");
    expect(releaseStatus.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
  });

  it("denies anonymous callers before role or metadata access", async () => {
    const anonymous = { ...ctx, isAuthenticated: () => false } as ToolContext;
    const result = await invoke(emptyInput, anonymous);
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "unauthenticated" } },
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  });

  it("denies authenticated customers and non-store staff", async () => {
    const result = await invoke();
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "forbidden" } },
    });
    expect(rpc.mock.calls.map((call) => call[1]._role)).toEqual([
      "admin",
      "super_admin",
      "store_manager",
    ]);
    expect(read).not.toHaveBeenCalled();
  });

  it("sanitizes role lookup failure and never reads release metadata afterward", async () => {
    rpc.mockResolvedValue({ data: true, error: { message: "PRIVATE_DRIVER" } });
    const result = await invoke();
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "role_check_failed" } },
    });
    expect(read).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain("PRIVATE_DRIVER");
  });

  it.each(["admin", "super_admin", "store_manager"])(
    "allows the actual %s role and validates the returned schema",
    async (role) => {
      rpc.mockImplementation((_name, params) =>
        Promise.resolve({ data: params._role === role, error: null }),
      );
      const pins = { expected_commit_sha: "a".repeat(40), expected_source_digest: "b".repeat(64) };
      const result = await invoke(pins);
      expect(result).not.toHaveProperty("isError", true);
      expect(read).toHaveBeenCalledWith(pins);
      expect(result.structuredContent).toEqual({ result: response });
      expect(releaseStatusSchema.safeParse(result.structuredContent?.result).success).toBe(true);
    },
  );

  it("rejects malformed inputs before metadata access even in direct handler calls", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    const result = await invoke({
      expected_commit_sha: "unknown",
      expected_source_digest: undefined,
    });
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "invalid_input" } },
    });
    expect(read).not.toHaveBeenCalled();
  });

  it("returns a fixed error for thrown role or metadata failures", async () => {
    rpc.mockRejectedValueOnce(new Error("PRIVATE_RPC"));
    const first = await invoke();
    expect(first).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "role_check_failed" } },
    });
    expect(JSON.stringify(first)).not.toContain("PRIVATE_RPC");
    rpc.mockResolvedValue({ data: true, error: null });
    read.mockImplementationOnce(() => {
      throw new Error("PRIVATE_BUILD_PATH");
    });
    const second = await invoke();
    expect(second).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "release_metadata_unavailable" } },
    });
    expect(JSON.stringify(second)).not.toContain("PRIVATE_BUILD_PATH");
  });
});
