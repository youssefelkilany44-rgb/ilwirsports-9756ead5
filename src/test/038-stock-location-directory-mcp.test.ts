// Direct adapter tests. The real HMAC is covered by the service suite; actual
// OAuth/role-scoped SDK normalization and SQL authority have separate gates.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StockLocationManageResult } from "@/lib/store/stock-location-contract";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), list: vi.fn(), manage: vi.fn() }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: mocks.guard,
  guardStaffError: () => ({
    isError: true,
    structuredContent: { error: { code: "forbidden" } },
    content: [{ type: "text", text: "Staff access required." }],
  }),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  jsonResult: (result: unknown, key: string) => ({
    structuredContent: { [key]: result },
    content: [{ type: "text", text: JSON.stringify({ [key]: result }) }],
  }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
    content: [{ type: "text", text: JSON.stringify({ code, message }) }],
  }),
}));
vi.mock("@/lib/store/stock-location.server", () => ({
  listStockLocations: mocks.list,
  manageStockLocation: mocks.manage,
  StockLocationError: class extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
}));
import { StockLocationError } from "@/lib/store/stock-location.server";
import listTool from "@/lib/mcp/tools/store-list-locations";
import manageTool from "@/lib/mcp/tools/store-manage-stock-locations";

const actor = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const previewInput = {
  mode: "preview",
  request: { operation: "create", code: "kl-room", name: "Kuala Lumpur room" },
} as const;
const approvedRequest = { ...previewInput.request, expected: null };
const preview: StockLocationManageResult = {
  mode: "preview",
  request: approvedRequest,
  confirmation_token: "opaque-service-fixture",
};
const confirmed: StockLocationManageResult = {
  mode: "confirmed",
  result: {
    schema_version: 1,
    changed: false,
    already_applied: true,
    receipt: {
      receipt_id: "33333333-3333-4333-8333-333333333333",
      actor_id: actor,
      operation_key: "a".repeat(64),
      location_id: id,
      request: approvedRequest,
      before: null,
      after: {
        id,
        code: "kl-room",
        name: "Kuala Lumpur room",
        is_active: true,
        version: "1",
        created_at: "2026-11-25T02:00:00+00:00",
        updated_at: "2026-11-25T02:00:00+00:00",
      },
      recorded_at: "2026-11-25T02:00:00+00:00",
    },
  },
};
const page = {
  schema_version: 1,
  coverage: "location_directory_only",
  items: [],
  complete: true,
  next_cursor: null,
};
const context = { getUserId: () => "untrusted-context-value-must-not-select-the-actor" };

beforeEach(() => {
  mocks.guard.mockReset().mockResolvedValue({ ok: true, userId: actor, role: "store_manager" });
  mocks.list.mockReset().mockResolvedValue(page);
  mocks.manage.mockReset().mockResolvedValue(preview);
});

describe("stock-location named MCP adapters", () => {
  it("declares the exact canonical names and separate read/write semantics", () => {
    expect(listTool.name).toBe("store_list_locations");
    expect(listTool.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    });
    expect(manageTool.name).toBe("store_manage_stock_locations");
    expect(manageTool.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    });
  });

  it("lists through the verified guard actor and bounded defaults without inventing an empty failure", async () => {
    const result = await Reflect.apply(listTool.handler, undefined, [{}, context]);
    expect(mocks.guard).toHaveBeenCalledWith(context, ["admin", "super_admin", "store_manager"]);
    expect(mocks.list).toHaveBeenCalledWith(actor, { include_inactive: false, limit: 50 });
    expect(result.structuredContent.result).toEqual(page);
    expect(mocks.manage).not.toHaveBeenCalled();
  });

  it("previews the exact request and forwards the returned signed approval only on a distinct confirm call", async () => {
    const previewResult = await Reflect.apply(manageTool.handler, undefined, [
      previewInput,
      context,
    ]);
    expect(previewResult.structuredContent.result).toEqual(preview);
    expect(mocks.manage.mock.calls).toEqual([[actor, previewInput]]);
    const confirm = {
      mode: "confirm",
      request: approvedRequest,
      confirmation_token: "opaque-service-fixture",
    };
    mocks.manage.mockResolvedValueOnce(confirmed);
    const result = await Reflect.apply(manageTool.handler, undefined, [confirm, context]);
    expect(mocks.manage.mock.calls[1]).toEqual([actor, confirm]);
    expect(result.structuredContent.result).toEqual(confirmed);
    expect(result.structuredContent.result.result.already_applied).toBe(true);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("denies both tools before any service access when the fresh guard refuses", async () => {
    mocks.guard.mockResolvedValue({ ok: false, code: "forbidden" });
    for (const [tool, input] of [
      [listTool, {}],
      [manageTool, previewInput],
    ] as const) {
      const result = await Reflect.apply(tool.handler, undefined, [input, context]);
      expect(result.isError).toBe(true);
    }
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.manage).not.toHaveBeenCalled();
  });

  it("checks authority again after preview instead of reusing the earlier staff decision", async () => {
    await Reflect.apply(manageTool.handler, undefined, [previewInput, context]);
    mocks.guard.mockResolvedValueOnce({ ok: false, code: "forbidden" });
    const result = await Reflect.apply(manageTool.handler, undefined, [
      { mode: "confirm", request: approvedRequest, confirmation_token: "opaque-service-fixture" },
      context,
    ]);
    expect(result.isError).toBe(true);
    expect(mocks.guard).toHaveBeenCalledTimes(2);
    expect(mocks.manage).toHaveBeenCalledTimes(1);
  });

  it("strictly rejects direct raw actor/tool/key injection, old previews and generic confirmation flags", async () => {
    for (const input of [
      { ...previewInput, actor_id: id },
      { ...previewInput, tool: "store_adjust_inventory" },
      { ...previewInput, operation_key: "a".repeat(64) },
      { ...previewInput, confirmation_token: "old-proof" },
      { ...previewInput, request: approvedRequest },
      { mode: "confirm", request: approvedRequest, confirm: true },
    ]) {
      const result = await Reflect.apply(manageTool.handler, undefined, [input, context]);
      expect(result.structuredContent.error.code).toBe("invalid_input");
    }
    const listResult = await Reflect.apply(listTool.handler, undefined, [
      { actor_id: id },
      context,
    ]);
    expect(listResult.structuredContent.error.code).toBe("invalid_input");
    expect(mocks.manage).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("preserves a typed stale refusal without starting a new preview or a current-state read", async () => {
    mocks.manage.mockRejectedValueOnce(
      new StockLocationError("confirmation_stale", "The location changed. Review a new preview."),
    );
    const input = {
      mode: "confirm",
      request: approvedRequest,
      confirmation_token: "opaque-service-fixture",
    };
    const result = await Reflect.apply(manageTool.handler, undefined, [input, context]);
    expect(result.structuredContent.error).toEqual({
      code: "confirmation_stale",
      message: "The location changed. Review a new preview.",
    });
    expect(mocks.manage.mock.calls).toEqual([[actor, input]]);
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it("sanitizes unrecognized provider exceptions and never returns empty or confirmed as a fallback", async () => {
    mocks.list.mockRejectedValueOnce(new Error("PRIVATE_PROVIDER_READ"));
    mocks.manage.mockRejectedValueOnce(new Error("PRIVATE_PROVIDER_WRITE"));
    for (const [tool, input] of [
      [listTool, {}],
      [manageTool, previewInput],
    ] as const) {
      const result = await Reflect.apply(tool.handler, undefined, [input, context]);
      expect(result.isError).toBe(true);
      expect(result.structuredContent.error.code).toBe("backend_unavailable");
      expect(result.structuredContent.result).toBeUndefined();
      expect(result.content[0].text).not.toContain("PRIVATE_PROVIDER");
    }
  });
});
