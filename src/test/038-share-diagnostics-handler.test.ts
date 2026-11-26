// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import tool from "@/lib/mcp/tools/store-share-diagnostics";
import { shareImageProbeUrl, shareDiagnosticSchema } from "@/lib/store/share-contract";
import { checkShare } from "@/lib/store/share-diagnostics.server";
const g = vi.hoisted(() => ({ allowed: false, inspect: vi.fn() }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () =>
    g.allowed ? { ok: true, userId: "actor-verified" } : { ok: false, code: "forbidden" },
  guardError: () => ({ isError: true }),
  errorResult: (message: string, code: string) => ({ isError: true, code, message }),
  jsonResult: (value: unknown, key: string) => ({ structuredContent: { [key]: value } }),
}));
vi.mock("@/lib/store/share-diagnostics.server", async (original) => ({
  ...(await original<typeof import("@/lib/store/share-diagnostics.server")>()),
  inspectStoreShare: g.inspect,
}));
const input = { kind: "product" as const, slug: "real-product" };
const canonical = "https://ilwirsports.app/product/real-product";
const call = (
  tool as unknown as {
    handler: (
      value: typeof input,
      ctx: object,
    ) => Promise<{
      isError?: boolean;
      structuredContent: { share_diagnostic: unknown };
    }>;
  }
).handler;
beforeEach(() => {
  g.allowed = false;
  g.inspect.mockReset();
});
describe("share diagnostic registered handler and trust boundary", () => {
  it("rejects non-admin before invoking the service", async () => {
    const result = await call(input, {});
    expect(result.isError).toBe(true);
    expect(g.inspect).not.toHaveBeenCalled();
  });
  it("passes only the verified actor and returns a typed result or explicit failure", async () => {
    g.allowed = true;
    const receipt = await checkShare(input, false);
    g.inspect.mockResolvedValueOnce(receipt);
    const result = await call(input, {});
    expect(g.inspect).toHaveBeenCalledWith("actor-verified", input);
    expect(shareDiagnosticSchema.parse(result.structuredContent.share_diagnostic)).toMatchObject({
      eligible: false,
      verified: false,
      links: null,
    });
    g.inspect.mockRejectedValueOnce(new Error("private internal detail"));
    const failed = await call(input, {});
    expect(failed).toMatchObject({ isError: true, code: "share_check_failed" });
    expect(JSON.stringify(failed)).not.toContain("private internal detail");
  });
  it("denies normalized and doubly encoded path escapes, arbitrary host and private storage", () => {
    const base = "https://storage.example";
    for (const url of [
      "https://ilwirsports.app/store/../store/test.png",
      "https://ilwirsports.app/store/%2e%2e/store/test.png",
      "https://ilwirsports.app/store/%252e%252e/test.png",
      "https://storage.example/storage/v1/object/private/store-assets/secret.png",
      "https://storage.example/storage/v1/object/public/digital-downloads/secret.png",
      "https://evil.test/storage/v1/object/public/store-assets/a.png",
    ])
      expect(shareImageProbeUrl(url, base)).toBeNull();
    expect(
      shareImageProbeUrl(
        "https://storage.example/storage/v1/object/public/store-assets/a.png",
        base,
      ),
    ).toBe("https://storage.example/storage/v1/object/public/store-assets/a.png");
  });
  it("requires the exact HTML content type, and respects robots none without image fetch", async () => {
    const mock = vi.fn(
      async () =>
        new Response("<html><head></head></html>", {
          headers: { "content-type": "application/x-text/html" },
        }),
    );
    const result = await checkShare(input, true, undefined, mock as typeof fetch);
    expect(result).toMatchObject({ canonical, verified: false, links: null });
    expect(mock).toHaveBeenCalledTimes(1);
    const robots = vi.fn(
      async () =>
        new Response('<html><head><meta name="robots" content="none"></head></html>', {
          headers: { "content-type": "text/html" },
        }),
    );
    expect((await checkShare(input, true, undefined, robots as typeof fetch)).issues).toContain(
      "Page declares noindex.",
    );
  });
});
