// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import tool from "@/lib/mcp/tools/store-attach-digital-asset";

const h = vi.hoisted(() => ({
  attach: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  safeUrl: vi.fn(),
}));

vi.mock("@/lib/store/digital-asset-upload", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/store/digital-asset-upload")>();
  return { ...actual, MAX_DIGITAL_ASSET_BYTES: 8 };
});
vi.mock("@/lib/ssrf-guard.server", () => ({ assertSafeUrl: h.safeUrl }));
vi.mock("@/lib/store/product-authority.server", () => ({ attachDigitalAsset: h.attach }));
vi.mock("@/lib/mcp/tools/_staff", () => ({
  STORE_ROLES: ["admin", "super_admin", "store_manager"],
  requireStaff: vi.fn(async () => ({ ok: true, userId: "staff-1" })),
  guardStaffError: vi.fn(() => ({ isError: true })),
}));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseServiceRole: () => ({
    storage: { from: () => ({ upload: h.upload, remove: h.remove }) },
  }),
}));

const productId = "00000000-0000-4000-8000-000000000010";
const ctx = {
  isAuthenticated: () => true,
  getToken: () => "t",
  getUserId: () => "staff-1",
} as unknown as ToolContext;
type Result = { isError?: boolean; structuredContent?: { error?: { code: string } } };
const run = () =>
  tool.handler(
    {
      product_id: productId,
      file_url: "https://files.example.test/guide.pdf",
      filename: "guide.pdf",
    } as never,
    ctx,
  ) as Promise<Result>;

beforeEach(() => {
  vi.clearAllMocks();
  h.safeUrl.mockResolvedValue(undefined);
  h.upload.mockResolvedValue({ error: null });
  h.remove.mockResolvedValue({ error: null });
  h.attach.mockResolvedValue({ id: "asset-1", version: 1, audit_failed: false });
});
afterEach(() => vi.unstubAllGlobals());

describe("remote digital asset stream limit", () => {
  it.each([undefined, "4"])(
    "cancels an oversized stream with content-length %s before uploading",
    async (length) => {
      let pulls = 0;
      const cancel = vi.fn();
      const stream = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            pulls += 1;
            controller.enqueue(new Uint8Array(4));
            if (pulls === 4) controller.close();
          },
          cancel,
        },
        { highWaterMark: 0 },
      );
      vi.stubGlobal(
        "fetch",
        vi.fn(
          async () =>
            new Response(stream, {
              headers: length ? { "content-length": length } : {},
            }),
        ),
      );

      const result = await run();

      expect(result.structuredContent?.error?.code).toBe("too_large");
      expect(cancel).toHaveBeenCalledOnce();
      expect(pulls).toBeLessThan(4);
      expect(h.upload).not.toHaveBeenCalled();
      expect(h.attach).not.toHaveBeenCalled();
    },
  );

  it("keeps a valid bounded file attachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(new TextEncoder().encode("%PDF-1.7"), {
            headers: { "content-type": "application/pdf" },
          }),
      ),
    );

    const result = await run();

    expect(result.isError).toBeUndefined();
    expect(h.upload).toHaveBeenCalledOnce();
    expect(h.attach).toHaveBeenCalledOnce();
  });

  it("returns a recoverable error when reading the remote stream fails", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("connection lost"));
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(stream)),
    );

    const result = await run();

    expect(result.isError).toBe(true);
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.attach).not.toHaveBeenCalled();
  });
});
