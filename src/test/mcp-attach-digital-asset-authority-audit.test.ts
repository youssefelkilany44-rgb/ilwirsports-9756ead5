// Behaviour proof for the digital attach audit. store_attach_digital_asset delegates the write to
// attachDigitalAsset (product-authority.server.ts), and the authority writes the single
// store.product_asset_attach audit row through logAdminMutation. The MCP tool no longer writes its own row
// (T160), so this file calls the real authority with mocked database and audit writers.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  audit: vi.fn(),
  tables: [] as Array<Record<string, unknown>>,
  from: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: h.audit }));
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaff: vi.fn(async () => ["store_manager"]),
  StaffAccessError: class StaffAccessError extends Error {},
  STORE_WRITE_ROLES: ["admin", "super_admin", "store_manager"],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => h.from(table) },
}));

import { attachDigitalAsset } from "@/lib/store/product-authority.server";

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const STORAGE_PATH = `digital/${PRODUCT}/1a2b3c4d-0000-4000-8000-000000000099.pdf`;
const INSERTED_ROW = { id: "asset-1", product_id: PRODUCT, version: 1, is_current: true };

// A thenable query builder: every chain method returns the builder, and awaiting it or calling
// maybeSingle/single resolves to the given result.
function builder(result: unknown) {
  const b: Record<string, unknown> = {};
  for (const method of ["update", "select", "eq", "order", "limit", "insert"]) {
    b[method] = vi.fn(() => b);
  }
  b.maybeSingle = vi.fn(async () => result);
  b.single = vi.fn(async () => result);
  b.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return b;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.audit.mockResolvedValue(undefined);
  // Order of product_digital_assets calls inside attachDigitalAsset: clear current, read max version, insert.
  h.from.mockReset();
  h.from
    .mockImplementationOnce(() => builder({ data: null, error: null }))
    .mockImplementationOnce(() => builder({ data: null, error: null }))
    .mockImplementationOnce(() => builder({ data: INSERTED_ROW, error: null }));
});

describe("attachDigitalAsset audits the attach (behaviour, real authority)", () => {
  it("writes exactly one store.product_asset_attach audit row attributed to the staff user", async () => {
    const row = await attachDigitalAsset(
      { productId: PRODUCT, storage_path: STORAGE_PATH, filename: "guide.pdf", mime: "application/pdf", bytes: 1024 },
      { supabase: {} as never, userId: "staff-1" } as never,
    );

    // C2-06 (788b2acd7): the result now also reports whether the audit write failed.
    expect(row).toEqual({ ...INSERTED_ROW, audit_failed: false });
    expect(h.audit).toHaveBeenCalledTimes(1);
    expect(h.audit.mock.calls[0][1]).toBe("staff-1");
    expect(h.audit.mock.calls[0][2]).toBe("store.product_asset_attach");
  });

  it("does not audit when the insert fails, because nothing was attached", async () => {
    h.from.mockReset();
    h.from
      .mockImplementationOnce(() => builder({ data: null, error: null }))
      .mockImplementationOnce(() => builder({ data: null, error: null }))
      .mockImplementationOnce(() => builder({ data: null, error: { message: "insert refused" } }));

    await expect(
      attachDigitalAsset(
        { productId: PRODUCT, storage_path: STORAGE_PATH, filename: "guide.pdf", mime: "application/pdf", bytes: 1024 },
        { supabase: {} as never, userId: "staff-1" } as never,
      ),
    ).rejects.toThrow("insert refused");
    expect(h.audit).not.toHaveBeenCalled();
  });
});
