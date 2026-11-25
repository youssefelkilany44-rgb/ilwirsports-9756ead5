// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, webcrypto } from "node:crypto";
import { inspectStaticGlb, GLB_STATIC_PROFILE, GLB_LIMITS } from "@/lib/store/media-glb";
import { fetchInspectedGlb, glbViewerReceipt, glbViewerUrl } from "@/lib/store/media-glb-fetch";
import { packGlb, triangleFixture } from "./fixtures/media-glb";

const base = "https://project.supabase.co";
function source() {
  const fixture = triangleFixture();
  const bytes = packGlb(fixture.json, fixture.binary);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const inspected = inspectStaticGlb(bytes);
  const asset = {
    publicUrl: base + "/storage/v1/object/public/store-assets/library/" + sha256 + ".glb",
    sha256,
    bytes: bytes.length,
    name: "A real test triangle",
    inspection: {
      profile: GLB_STATIC_PROFILE,
      sha256,
      mime: "model/gltf-binary",
      bytes: bytes.length,
      summary: { ...inspected.summary, texturePixels: inspected.headerTexturePixels },
    },
  };
  return { asset, bytes };
}
function response(bytes: Uint8Array, length = bytes.length): Response {
  return new Response(new Uint8Array(bytes).buffer, {
    headers: { "content-length": String(length) },
  });
}
beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("immutable inspected model fetch", () => {
  it("checks actual bytes and measured summary without credentials or redirects", async () => {
    const { asset, bytes } = source();
    const fetcher = vi.fn().mockResolvedValue(response(bytes));
    vi.stubGlobal("fetch", fetcher);
    const result = await fetchInspectedGlb(asset, base, new AbortController().signal);
    expect(result.bytes).toEqual(bytes);
    expect(result.inspection.summary.worldBounds).toEqual(asset.inspection.summary.worldBounds);
    expect(fetcher).toHaveBeenCalledWith(
      asset.publicUrl,
      expect.objectContaining({
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      }),
    );
  });

  it.each([
    (url: string) => url.replace("project.supabase.co", "other.supabase.co"),
    (url: string) => url.replace("/object/public/", "/object/sign/"),
    (url: string) => url.replace("/store-assets/", "/paid-downloads/"),
    (url: string) => url + "?token=private",
    (url: string) => url + "#fragment",
    (url: string) => url.replace("https://", "https://user:password@"),
  ])("rejects a noncanonical or capability-bearing URL before any fetch", async (modify) => {
    const { asset } = source();
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      fetchInspectedGlb(
        { ...asset, publicUrl: modify(asset.publicUrl) },
        base,
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("requires a complete bound receipt and rejects unknown fields or policy versions", () => {
    const { asset } = source();
    expect(glbViewerUrl(asset, base)).toBe(asset.publicUrl);
    expect(() => glbViewerReceipt({ ...asset, inspection: null })).toThrow();
    expect(() =>
      glbViewerReceipt({ ...asset, inspection: { ...asset.inspection, policy: "other" } }),
    ).toThrow();
    expect(() =>
      glbViewerReceipt({
        ...asset,
        inspection: {
          ...asset.inspection,
          summary: { ...asset.inspection.summary, policyVersion: 2 },
        },
      }),
    ).toThrow();
    expect(() =>
      glbViewerReceipt({
        ...asset,
        inspection: {
          ...asset.inspection,
          summary: { ...asset.inspection.summary, textureCount: 1, texturePixels: 0 },
        },
      }),
    ).toThrow();
    expect(() => glbViewerReceipt({ ...asset, bytes: asset.bytes + 1 })).toThrow();
    expect(() => glbViewerReceipt({ ...asset, sha256: "A".repeat(64) })).toThrow();
  });

  it("refuses a SHA mismatch even when length and header remain valid", async () => {
    const { asset, bytes } = source();
    bytes[bytes.length - 1] = 1;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(bytes)));
    await expect(fetchInspectedGlb(asset, base, new AbortController().signal)).rejects.toThrow(
      /checksum/,
    );
  });

  it("compares receipt counts and actual world bounds after the hash matches", async () => {
    const { asset, bytes } = source();
    asset.inspection.summary.triangleCount = 2;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(bytes)));
    await expect(fetchInspectedGlb(asset, base, new AbortController().signal)).rejects.toThrow(
      /inspection/,
    );
  });

  it("caps the response header and cancels an oversized body before parsing", async () => {
    const { asset } = source();
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel: cancelled });
    const reply = new Response(body, {
      headers: { "content-length": String(GLB_LIMITS.bytes + 1) },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply));
    await expect(fetchInspectedGlb(asset, base, new AbortController().signal)).rejects.toThrow(
      /size/,
    );
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it("stops a stream that exceeds its immutable receipt length", async () => {
    const { asset, bytes } = source();
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(bytes.length + 1));
      },
      cancel: cancelled,
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
    await expect(fetchInspectedGlb(asset, base, new AbortController().signal)).rejects.toThrow(
      /length/,
    );
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it("refuses a truncated response and any followed redirect", async () => {
    const { asset, bytes } = source();
    const short = response(bytes.subarray(0, bytes.length - 1));
    const redirected = response(bytes);
    Object.defineProperty(redirected, "redirected", { value: true });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(short).mockResolvedValueOnce(redirected));
    await expect(fetchInspectedGlb(asset, base, new AbortController().signal)).rejects.toThrow(
      /incomplete/,
    );
    await expect(fetchInspectedGlb(asset, base, new AbortController().signal)).rejects.toThrow(
      /read/,
    );
  });

  it("does not start a cancelled request", async () => {
    const { asset } = source();
    const control = new AbortController();
    control.abort();
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(fetchInspectedGlb(asset, base, control.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("aborts the actual transport at the fixed deadline and clears the timer", async () => {
    vi.useFakeTimers();
    const { asset } = source();
    let transport: AbortSignal | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url, options: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            transport = options.signal as AbortSignal;
            transport.addEventListener(
              "abort",
              () => reject(new DOMException("Aborted", "AbortError")),
              { once: true },
            );
          }),
      ),
    );
    const pending = fetchInspectedGlb(asset, base, new AbortController().signal);
    const check = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(15_000);
    await check;
    expect(transport?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
