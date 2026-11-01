// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  class SsrfBlockedError extends Error {}
  return {
    SsrfBlockedError,
    assertSafeUrl: vi.fn(async (_url: string) => {}),
    upload: vi.fn(async () => ({ error: null })),
    getPublicUrl: vi.fn(() => ({ data: { publicUrl: "https://storage.example.org/image" } })),
    reportServerError: vi.fn(async () => {}),
  };
});

vi.mock("@/lib/ssrf-guard.server", () => ({
  assertSafeUrl: h.assertSafeUrl,
  SsrfBlockedError: h.SsrfBlockedError,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    storage: {
      from: vi.fn(() => ({ upload: h.upload, getPublicUrl: h.getPublicUrl })),
    },
  },
}));
vi.mock("@/lib/error-reporter.server", () => ({ reportServerError: h.reportServerError }));

import { brandImageAssetForStore } from "@/lib/brand-image.server";

const safeUrl = "https://images.example.org/product.png";
const privateRedirectUrl = "http://127.0.0.1/admin";
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

function oversizedOpenResponse(contentLength?: string) {
  let sent = false;
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
    },
    pull(value) {
      if (sent) return;
      sent = true;
      value.enqueue(new Uint8Array(MAX_IMAGE_BYTES + 1));
    },
    cancel() {
      cancelled = true;
    },
  });
  return {
    response: new Response(body, {
      status: 200,
      headers: {
        "content-type": "image/png",
        ...(contentLength === undefined ? {} : { "content-length": contentLength }),
      },
    }),
    get cancelled() { return cancelled; },
    closeForCleanup() {
      try {
        controller?.error(new Error("test cleanup"));
      } catch {
        // The bounded reader may already have cancelled the source.
      }
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.assertSafeUrl.mockReset().mockResolvedValue(undefined);
  h.upload.mockReset().mockResolvedValue({ error: null });
  h.getPublicUrl.mockReset().mockReturnValue({ data: { publicUrl: "https://storage.example.org/image" } });
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => vi.unstubAllGlobals());

describe("product-media source image fetch boundary", () => {
  it("revalidates a redirect target before fetching and blocks a private redirect", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _options?: RequestInit) =>
      new Response(null, { status: 302, headers: { location: privateRedirectUrl } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    h.assertSafeUrl.mockImplementation(async (url: string) => {
      if (url === privateRedirectUrl) throw new h.SsrfBlockedError("blocked private address");
    });

    await expect(brandImageAssetForStore(safeUrl)).rejects.toThrow(/could not be safely fetched/i);

    expect(h.assertSafeUrl).toHaveBeenNthCalledWith(1, safeUrl);
    expect(h.assertSafeUrl).toHaveBeenNthCalledWith(2, privateRedirectUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ redirect: "manual" });
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("bounds all redirect and URL checks under one total request timeout", async () => {
    vi.useFakeTimers();
    h.assertSafeUrl.mockImplementation(async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 6000));
    });
    const fetchMock = vi.fn(async (_url: string | URL | Request, options?: RequestInit) => {
      if (options?.signal?.aborted) throw new Error("aborted");
      return new Response(null, { status: 302, headers: { location: "https://cdn.example.org/image.png" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const pending = brandImageAssetForStore(safeUrl);
      const settled = pending.then(() => null, (error: unknown) => error);
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await settled;
      expect(result).toBeInstanceOf(Error);
      expect((result as Error).message).toMatch(/timed out/i);
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.assertSafeUrl).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect((fetchMock.mock.calls[1]?.[1] as RequestInit).signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["missing Content-Length", undefined],
    ["lying low Content-Length", "1"],
  ])("cancels an oversized stream with %s", async (_name, contentLength) => {
    const oversized = oversizedOpenResponse(contentLength);
    vi.stubGlobal("fetch", vi.fn(async () => oversized.response));

    const pending = brandImageAssetForStore(safeUrl);
    const outcome = await Promise.race([
      pending.then(() => "resolved", () => "rejected"),
      new Promise<"pending">((resolve) => setTimeout(() => resolve("pending"), 250)),
    ]);
    if (outcome === "pending") {
      oversized.closeForCleanup();
      await pending.catch(() => undefined);
    }

    expect(outcome).toBe("rejected");
    expect(oversized.cancelled).toBe(true);
    expect(h.upload).not.toHaveBeenCalled();
  });
});
