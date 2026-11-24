import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildImportDraftRow } from "@/lib/product-import-normalize";

const h = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  persist: vi.fn(),
  audit: vi.fn(),
  ssrf: vi.fn(async (_url: string) => undefined),
}));
type HandlerArgs = { data: unknown; context: { userId: string } };
type MockServerChain = {
  middleware: () => MockServerChain;
  inputValidator: (fn: (data: unknown) => unknown) => MockServerChain;
  handler: (fn: (args: HandlerArgs) => Promise<unknown>) => (args: HandlerArgs) => Promise<unknown>;
};
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator: (data: unknown) => unknown = (data) => data;
    const chain: MockServerChain = {
      middleware: () => chain,
      inputValidator: (fn) => {
        validator = fn;
        return chain;
      },
      handler: (fn) => (args) => fn({ ...args, data: validator(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table !== "user_roles") throw new Error("Unexpected direct catalog write: " + table);
      return {
        select: () => ({
          eq: async () => ({ data: h.roles.map((role) => ({ role })), error: null }),
        }),
      };
    },
  },
}));
vi.mock("@/lib/ssrf-guard.server", () => ({ assertSafeUrl: h.ssrf }));
vi.mock("@/lib/import-draft.server", () => ({ persistImportDraft: h.persist }));
vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: h.audit }));

import { saveStructuredAgentImportDraft } from "@/lib/product-import.functions";

type StructuredSaveArgs = {
  data: { rawJson: string; rowIndex: number; requestId: string };
  context: { userId: string };
};
const invoke = saveStructuredAgentImportDraft as unknown as (
  args: StructuredSaveArgs,
) => Promise<{ id: string; slug: string; title: string }>;

const req = "11111111-1111-4111-8111-111111111111";
const source = "https://supplier.example/products/verified-top";
const makeJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    schema_version: "ilwir.product-import.v1",
    products: [
      {
        source_url: source,
        title: "Source verified top",
        description: "Sourced facts",
        currency: "MYR",
        price_cents: 8790,
        variants: [{ sku: "TOP-S", size: "S", stock: 9, price_cents: 8500 }],
        ...over,
      },
    ],
  });

beforeEach(() => {
  h.roles = ["admin"];
  h.persist
    .mockReset()
    .mockResolvedValue({ id: req, slug: "source-top-import", title: "Source verified top" });
  h.audit.mockReset().mockResolvedValue(undefined);
  h.ssrf.mockReset().mockResolvedValue(undefined);
});

describe("Spec037 A05 real structured-agent server handler contract", () => {
  it("validates original JSON on server, checks role/SSRF and persists via canonical writer", async () => {
    const result = await invoke({
      data: { rawJson: makeJson(), rowIndex: 0, requestId: req },
      context: { userId: "staff-user" },
    });
    expect(result.id).toBe(req);
    expect(h.ssrf).toHaveBeenCalledExactlyOnceWith(source);
    expect(h.persist).toHaveBeenCalledTimes(1);
    const args = h.persist.mock.calls[0];
    expect(args[1]).toBe("staff-user");
    expect(args[2]).toBe(req);
    const normalized = args[3];
    expect(normalized.supplierPriceCents).toBe(8790);
    expect(normalized.variants[0]).toMatchObject({
      sku: "TOP-S",
      stockClaim: 9,
      supplierPriceCents: 8500,
    });
    const row = buildImportDraftRow(normalized, "q1234");
    expect(row.price_cents).toBe(0);
    expect(row.is_active).toBe(false);
    expect(h.audit).toHaveBeenCalledTimes(1);
  });

  it("rejects non-staff role before attempting any catalog write", async () => {
    h.roles = ["member"];
    await expect(
      invoke({
        data: { rawJson: makeJson(), rowIndex: 0, requestId: req },
        context: { userId: "ordinary-user" },
      }),
    ).rejects.toThrow(/Staff access required/);
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("rejects malformed SKUs and schema version before persisting", async () => {
    const duplicates = makeJson({ variants: [{ sku: "TOP-S" }, { sku: "top-s" }] });
    await expect(
      invoke({
        data: { rawJson: duplicates, rowIndex: 0, requestId: req },
        context: { userId: "staff-user" },
      }),
    ).rejects.toThrow(/duplicate/i);
    const wrongVersion = makeJson().replace("ilwir.product-import.v1", "ilwir.product-import.v2");
    await expect(
      invoke({
        data: { rawJson: wrongVersion, rowIndex: 0, requestId: req },
        context: { userId: "staff-user" },
      }),
    ).rejects.toThrow(/schema_version/);
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("blocks unsafe DNS/source verification and keeps draft authority untouched", async () => {
    h.ssrf.mockRejectedValueOnce(new Error("Private DNS/SSRF denied"));
    await expect(
      invoke({
        data: { rawJson: makeJson(), rowIndex: 0, requestId: req },
        context: { userId: "staff-user" },
      }),
    ).rejects.toThrow(/Private DNS/);
    expect(h.persist).not.toHaveBeenCalled();
  });

  it("refuses missing row and malformed request id", async () => {
    await expect(
      invoke({
        data: { rawJson: makeJson(), rowIndex: 1, requestId: req },
        context: { userId: "staff-user" },
      }),
    ).rejects.toThrow(/No product at this index/);
    expect(() =>
      invoke({
        data: { rawJson: makeJson(), rowIndex: 0, requestId: "not-uuid" },
        context: { userId: "staff-user" },
      }),
    ).toThrow();
    expect(h.persist).not.toHaveBeenCalled();
  });
});
