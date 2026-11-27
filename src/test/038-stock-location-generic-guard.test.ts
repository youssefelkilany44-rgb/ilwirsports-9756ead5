// Actual handlers, Zod shapes, result formatters and table guards. Only the
// verified-admin, privileged client and audit boundaries are substituted.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const boundary = vi.hoisted(() => ({
  admin: vi.fn(),
  serviceFactory: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/mcp/tools/_admin", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/mcp/tools/_admin")>("@/lib/mcp/tools/_admin");
  return { ...actual, requireAdmin: boundary.admin, supabaseServiceRole: boundary.serviceFactory };
});
vi.mock("@/lib/mcp/tools/_admin-audit", async () => {
  const actual = await vi.importActual<typeof import("@/lib/mcp/tools/_admin-audit")>(
    "@/lib/mcp/tools/_admin-audit",
  );
  return { ...actual, logAdminMutation: boundary.audit };
});
import insertTool from "@/lib/mcp/tools/admin-insert";
import updateTool from "@/lib/mcp/tools/admin-update";
import deleteTool from "@/lib/mcp/tools/admin-delete";

const actor = "11111111-1111-4111-8111-111111111111";
const locationId = "22222222-2222-4222-8222-222222222222";
const receiptId = "33333333-3333-4333-8333-333333333333";
const context = { getUserId: () => "untrusted-context-value" };
const service = { from: boundary.from, rpc: boundary.rpc };
const reason = "Exercise the dedicated stock-location authority boundary";
const location = {
  id: locationId,
  code: "qa-room",
  name: "Private location fixture",
  is_active: true,
  version: "1",
  created_at: "2026-11-25T02:00:00+00:00",
  updated_at: "2026-11-25T02:00:00+00:00",
};
const forgedOperation = {
  receipt_id: receiptId,
  operation_key: "a".repeat(64),
  actor_id: actor,
  location_id: locationId,
  request: { operation: "create", code: location.code, name: location.name, expected: null },
  before_snapshot: null,
  after_snapshot: location,
  recorded_at: location.updated_at,
};
function filtersFor(table: string) {
  return table.toLowerCase() === "store_stock_location_operations"
    ? [{ column: "receipt_id", op: "eq", value: receiptId }]
    : [{ column: "id", op: "eq", value: locationId }];
}
const operations = [
  {
    name: "admin_insert",
    tool: insertTool,
    payload: (table: string, dryRun: boolean) => ({
      table,
      rows: [
        table.toLowerCase() === "store_stock_location_operations" ? forgedOperation : location,
      ],
      dry_run: dryRun,
      reason,
    }),
  },
  {
    name: "admin_update",
    tool: updateTool,
    payload: (table: string, dryRun: boolean) => ({
      table,
      patch:
        table.toLowerCase() === "store_stock_location_operations"
          ? { after_snapshot: { ...location, name: "Rewritten receipt" } }
          : { name: "Unapproved rename", is_active: false },
      filters: filtersFor(table),
      max_rows: 1,
      dry_run: dryRun,
      reason,
    }),
  },
  {
    name: "admin_delete",
    tool: deleteTool,
    payload: (table: string, dryRun: boolean) => ({
      table,
      filters: filtersFor(table),
      max_rows: 1,
      confirm: true,
      returning: table.toLowerCase() === "store_stock_location_operations" ? "receipt_id" : "id",
      dry_run: dryRun,
      reason,
    }),
  },
] as const;
const targets = ["store_stock_locations", "store_stock_location_operations"] as const;
const cases = operations.flatMap((operation) =>
  targets.flatMap((canonicalTable) =>
    [false, true].flatMap((uppercase) =>
      [false, true].map((dryRun) => ({
        ...operation,
        table: uppercase ? canonicalTable.toUpperCase() : canonicalTable,
        spelling: uppercase ? "uppercase" : "lowercase",
        dryRun,
      })),
    ),
  ),
);

const errorEnvelope = z.object({
  isError: z.literal(true),
  structuredContent: z.object({
    error: z.object({ code: z.string(), message: z.string().min(1) }),
  }),
  content: z.array(z.object({ type: z.literal("text"), text: z.string().min(1) })).min(1),
});
function parseActualInput(
  tool: typeof insertTool | typeof updateTool | typeof deleteTool,
  value: unknown,
) {
  if (!tool.inputSchema) throw new Error("Generic admin handler is missing its real input schema");
  return z.object(tool.inputSchema).parse(value);
}
function assertNoPrivilegedWork() {
  expect(boundary.serviceFactory).not.toHaveBeenCalled();
  expect(boundary.from).not.toHaveBeenCalled();
  expect(boundary.rpc).not.toHaveBeenCalled();
  expect(boundary.audit).not.toHaveBeenCalled();
}

beforeEach(() => {
  boundary.admin.mockReset().mockResolvedValue({ ok: true, userId: actor });
  boundary.serviceFactory.mockReset().mockReturnValue(service);
  boundary.from.mockReset().mockImplementation(() => {
    throw new Error("Unexpected privileged table access");
  });
  boundary.rpc.mockReset().mockImplementation(() => {
    throw new Error("Unexpected privileged RPC access");
  });
  boundary.audit.mockReset().mockResolvedValue(undefined);
});

describe("private stock-directory tables are unreachable through generic admin writes", () => {
  it.each(cases)(
    "$name refuses $table ($spelling, dry_run=$dryRun) before all privileged work",
    async ({ name, tool, payload, table, dryRun }) => {
      // Parse the actual exported input shape. Valid filters/reason and explicit
      // delete confirmation prevent an unrelated validation failure passing.
      const input = parseActualInput(tool, payload(table, dryRun));
      expect(input.table).toBe(table);
      expect(input.dry_run).toBe(dryRun);
      expect(input.reason).toBe(reason);
      if (name === "admin_delete") expect(input).toMatchObject({ confirm: true });
      const reply: unknown = await Reflect.apply(tool.handler, undefined, [input, context]);
      const refusal = errorEnvelope.parse(reply);
      // The pinned baseline denies by allowlist. Root's explicit protected-name
      // addition produces the other code; both must stop before even dry-run IO.
      expect(["table_not_writable", "store_catalog_guard_required"]).toContain(
        refusal.structuredContent.error.code,
      );
      expect(boundary.admin).toHaveBeenCalledTimes(1);
      expect(boundary.admin).toHaveBeenCalledWith(context);
      assertNoPrivilegedWork();
    },
  );

  it.each(operations)(
    "$name honors denied authority even for an otherwise allowlisted table",
    async ({ tool, payload }) => {
      boundary.admin.mockResolvedValueOnce({
        ok: false,
        code: "forbidden",
        error: "Admin access required.",
      });
      const input = parseActualInput(tool, payload("venues", false));
      const reply: unknown = await Reflect.apply(tool.handler, undefined, [input, context]);
      expect(errorEnvelope.parse(reply).structuredContent.error).toEqual({
        code: "forbidden",
        message: "Admin access required.",
      });
      expect(boundary.admin).toHaveBeenCalledTimes(1);
      expect(boundary.admin).toHaveBeenCalledWith(context);
      assertNoPrivilegedWork();
    },
  );

  it("control: an authorized allowlisted insert preview reaches the real service/audit call sites", async () => {
    const input = parseActualInput(insertTool, {
      table: "venues",
      rows: [{ name: "Venue metadata fixture" }],
      dry_run: true,
      reason,
    });
    const reply: unknown = await Reflect.apply(insertTool.handler, undefined, [input, context]);
    expect(reply).toMatchObject({
      structuredContent: { result: { dry_run: true, would_insert: 1 } },
    });
    expect(boundary.admin).toHaveBeenCalledTimes(1);
    expect(boundary.admin).toHaveBeenCalledWith(context);
    expect(boundary.serviceFactory).toHaveBeenCalledTimes(1);
    expect(boundary.audit).toHaveBeenCalledTimes(1);
    expect(boundary.audit).toHaveBeenCalledWith(
      service,
      actor,
      "admin_insert.dry_run",
      expect.objectContaining({ table: "venues", dryRun: true, rowCount: 1 }),
    );
    expect(boundary.from).not.toHaveBeenCalled();
    expect(boundary.rpc).not.toHaveBeenCalled();
  });
});
