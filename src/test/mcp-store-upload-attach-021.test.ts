// 021 T043 / FR-027 — store_attach_digital_asset accepts storage_path, the object the signed upload wrote. The tool
// must check the object exists at the bound path before it attaches. A merchant's own upload is never deleted by the
// attach path. The file_url path is unchanged and is covered by its existing suites.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import tool from "@/lib/mcp/tools/store-attach-digital-asset";

const h = vi.hoisted(() => ({
  attach: vi.fn(),
  audit: vi.fn(),
  list: vi.fn(),
  sign: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/store/product-authority.server", () => ({ attachDigitalAsset: h.attach }));
vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: h.audit }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    storage: { from: () => ({ list: h.list, remove: h.remove, createSignedUrl: h.sign }) },
  }),
}));

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const OBJECT_NAME = "1a2b3c4d-0000-4000-8000-000000000099.pdf";
const STORAGE_PATH = `digital/${PRODUCT}/${OBJECT_NAME}`;
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

type Result = { isError?: boolean; structuredContent?: Record<string, any> };
const run = (args: Record<string, unknown>) =>
  tool.handler({ product_id: PRODUCT, ...args } as never, ctx) as Promise<Result>;

beforeEach(() => {
  h.attach.mockReset().mockResolvedValue({ id: "row-1", version: 1 });
  h.audit.mockReset().mockResolvedValue(undefined);
  h.list.mockReset().mockResolvedValue({ data: [{ name: OBJECT_NAME, metadata: { size: 1024, mimetype: "application/pdf" } }], error: null });
  h.remove.mockReset().mockResolvedValue({});
  h.sign.mockReset().mockResolvedValue({ data: { signedUrl: "https://storage.example.test/signed" }, error: null });
  const header = new Uint8Array(512).fill(65);
  header.set(new TextEncoder().encode("%PDF-1.7"));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(header, {
    status: 206, headers: { "content-range": "bytes 0-511/1024" },
  })));
});

afterEach(() => vi.unstubAllGlobals());

describe("021 T043 attach by storage_path requires the object to exist at the bound path", () => {
  it("attaches the uploaded object with its real size and MIME, through the authority as the staff user", async () => {
    const r = await run({ storage_path: STORAGE_PATH, filename: "guide.pdf" });
    expect(r.isError).toBeUndefined();
    expect(h.attach).toHaveBeenCalledWith(
      expect.objectContaining({ productId: PRODUCT, storage_path: STORAGE_PATH, filename: "guide.pdf", bytes: 1024, mime: "application/pdf" }),
      expect.objectContaining({ userId: "staff-1" }),
    );
    // The audit row is written by attachDigitalAsset itself. It is proven by behaviour in
    // mcp-attach-digital-asset-authority-audit.test.ts, so the tool must not add a second row here.
    expect(h.audit).not.toHaveBeenCalled();
  });

  it("refuses a storage_path that is not a digital asset path for this product, before any storage call", async () => {
    const r = await run({ storage_path: `digital/00000000-0000-4000-8000-0000000000ff/${OBJECT_NAME}`, filename: "guide.pdf" });
    expect(r.structuredContent?.error?.code).toBe("path_not_for_product");
    expect(h.list).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("refuses when no object exists at the path (the upload never happened)", async () => {
    h.list.mockResolvedValue({ data: [], error: null });
    const r = await run({ storage_path: STORAGE_PATH, filename: "guide.pdf" });
    expect(r.structuredContent?.error?.code).toBe("object_missing");
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("refuses an object over the 200 MB cap, from the stored size", async () => {
    h.list.mockResolvedValue({ data: [{ name: OBJECT_NAME, metadata: { size: 200 * 1024 * 1024 + 1, mimetype: "application/pdf" } }], error: null });
    const r = await run({ storage_path: STORAGE_PATH, filename: "guide.pdf" });
    expect(r.structuredContent?.error?.code).toBe("too_large");
    expect(h.attach).not.toHaveBeenCalled();
  });

  it("a failed attach leaves the merchant's uploaded object in place (never removed here)", async () => {
    h.attach.mockRejectedValue(new Error("version conflict"));
    const r = await run({ storage_path: STORAGE_PATH, filename: "guide.pdf" });
    expect(r.structuredContent?.error?.code).toBe("attach_failed");
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("needs exactly one source: a file_url or a storage_path, not neither and not both", async () => {
    const neither = await run({});
    expect(neither.structuredContent?.error?.code).toBe("missing_source");
    const both = await run({ storage_path: STORAGE_PATH, file_url: "https://example.com/a.pdf", filename: "a.pdf" });
    expect(both.structuredContent?.error?.code).toBe("ambiguous_source");
    expect(h.attach).not.toHaveBeenCalled();
  });
});
