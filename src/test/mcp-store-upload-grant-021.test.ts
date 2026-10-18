// 021 T043 / FR-027 — store_create_digital_upload. Behaviour: the staff check, the policy helpers, the diff hash, and the
// order audit-then-grant. The Supabase client, the audit writer and the staff guard are mocked; the tool handler runs.
// Disposition / process note: the tool was written before this test in this pass, so this file verifies it rather than
// witnessing a RED for it. The attach-by-storage_path test (mcp-store-upload-attach-021) is the true RED.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import tool from "@/lib/mcp/tools/store-create-digital-upload";

const h = vi.hoisted(() => ({
  order: [] as string[],
  audit: vi.fn(),
  createSignedUploadUrl: vi.fn(),
  product: { current: null as Record<string, unknown> | null },
}));

vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));

vi.mock("@/lib/mcp/tools/_admin-audit", () => ({ logAdminMutation: h.audit }));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: h.product.current, error: null }) }),
      }),
    }),
    storage: { from: () => ({ createSignedUploadUrl: h.createSignedUploadUrl }) },
  }),
}));

const PRODUCT = "00000000-0000-4000-8000-000000000010";
const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "staff-1" } as unknown as ToolContext;

type Result = { isError?: boolean; structuredContent?: Record<string, any> };
const run = (args: Record<string, unknown>) =>
  tool.handler({ product_id: PRODUCT, ext: "pdf", confirm: false, ...args } as never, ctx) as Promise<Result>;

async function previewHash(args: Record<string, unknown> = {}) {
  const r = await run({ confirm: false, ...args });
  return r.structuredContent?.diff_hash as string;
}

beforeEach(() => {
  h.order.length = 0;
  h.audit.mockReset().mockImplementation(async () => { h.order.push("audit"); });
  h.createSignedUploadUrl.mockReset().mockImplementation(async () => {
    h.order.push("grant");
    return { data: { signedUrl: "https://storage.example/upload/sign/store-digital/x?token=t", token: "t" }, error: null };
  });
  h.product.current = { id: PRODUCT };
});

describe("021 T043 preview is metadata only", () => {
  it("returns the diff hash and writes nothing, issues no grant", async () => {
    const r = await run({ confirm: false, ext: "pdf", bytes: 1024 });
    expect(r.structuredContent?.diff_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(r.structuredContent?.preview).toMatchObject({ ext: "pdf", bytes: 1024, grant_issued: false, expires_in_seconds: 7200 });
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });
});

describe("021 T043 confirm needs the previewed hash", () => {
  it("confirm without diff_hash is refused and issues no grant", async () => {
    const r = await run({ confirm: true });
    expect(r.structuredContent?.error?.code).toBe("diff_hash_required");
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("a changed request (different size) is refused as stale_preview", async () => {
    const hash = await previewHash({ bytes: 1024 });
    const r = await run({ confirm: true, bytes: 2048, diff_hash: hash });
    expect(r.structuredContent?.error?.code).toBe("stale_preview");
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });
});

describe("021 T043 confirm audits first, then issues the grant", () => {
  it("writes one audit row, then creates a path under the product, and returns the URL once", async () => {
    const hash = await previewHash({ bytes: 1024 });
    const r = await run({ confirm: true, bytes: 1024, diff_hash: hash, trace_id: "t-1" });
    expect(r.isError).toBeUndefined();
    expect(h.order).toEqual(["audit", "grant"]);
    const auditArg = h.audit.mock.calls[0][2];
    expect(auditArg).toBe("store.product_asset_upload_grant");
    const path = h.createSignedUploadUrl.mock.calls[0][0] as string;
    expect(path.startsWith(`digital/${PRODUCT}/`)).toBe(true);
    expect(path.endsWith(".pdf")).toBe(true);
    expect(r.structuredContent).toMatchObject({ product_id: PRODUCT, path, expires_in_seconds: 7200, token: "t" });
  });

  it("the audit row carries the path and the TTL, never the signed URL or token", async () => {
    const hash = await previewHash({ bytes: 1024 });
    await run({ confirm: true, bytes: 1024, diff_hash: hash });
    const meta = h.audit.mock.calls[0][3];
    expect(meta.extra).toMatchObject({ product_id: PRODUCT, ext: "pdf", expires_in_seconds: 7200 });
    expect(JSON.stringify(meta)).not.toMatch(/token=|signedUrl|"token"/);
  });
});

describe("021 T043 policy refusals issue nothing", () => {
  it("an executable is refused by the allow-list before any read or audit", async () => {
    const r = await run({ confirm: false, ext: "exe" });
    expect(r.structuredContent?.error?.code).toBe("DIGITAL_ASSET_TYPE_REJECTED");
    expect(h.audit).not.toHaveBeenCalled();
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("a file over 200 MB is refused", async () => {
    const r = await run({ confirm: false, bytes: 200 * 1024 * 1024 + 1 });
    expect(r.structuredContent?.error?.code).toBe("DIGITAL_ASSET_TOO_LARGE");
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("when the audit row cannot be written, no grant is issued (fail closed)", async () => {
    const hash = await previewHash({ bytes: 1024 });
    h.audit.mockReset().mockRejectedValue(new Error("Admin audit write failed: down"));
    const r = await run({ confirm: true, bytes: 1024, diff_hash: hash });
    expect(r.structuredContent?.error?.code).toBe("audit_failed");
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("a storage failure after the audit is reported as grant_failed, not as success", async () => {
    const hash = await previewHash({ bytes: 1024 });
    h.createSignedUploadUrl.mockReset().mockResolvedValue({ data: null, error: { message: "bucket missing" } });
    const r = await run({ confirm: true, bytes: 1024, diff_hash: hash });
    expect(r.structuredContent?.error?.code).toBe("grant_failed");
    expect(r.structuredContent?.error?.message).toMatch(/audit row was written/);
  });
});
