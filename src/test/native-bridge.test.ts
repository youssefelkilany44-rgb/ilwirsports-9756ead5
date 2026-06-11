// @vitest-environment happy-dom
/**
 * Native bridge safety:
 *  - misuse reporter fires exactly once per session on web
 *  - never fires on native (Capacitor.isNativePlatform() === true)
 *  - triggerHaptic never throws on web and degrades to a no-op
 *  - when @/lib/error-reporter is unavailable, the fallback POST to
 *    /api/public/log-error carries the expected payload shape.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reportMock = vi.fn().mockResolvedValue(undefined);

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: reportMock,
}));

type FetchCall = { url: string; init: RequestInit };
const fetchCalls: FetchCall[] = [];

beforeEach(() => {
  reportMock.mockClear();
  fetchCalls.length = 0;
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    fetchCalls.push({ url: String(url), init });
    return new Response("ok", { status: 200 });
  }) as any;
  delete (window as any).Capacitor;
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function freshModule() {
  vi.resetModules();
  return await import("@/lib/native-bridge");
}

describe("native-bridge web safety", () => {
  it("safeIsCapacitor() is false on web", async () => {
    const mod = await freshModule();
    expect(mod.safeIsCapacitor()).toBe(false);
  });

  it("triggerHaptic does not throw on web and reports misuse exactly once per session", async () => {
    const mod = await freshModule();
    mod.__resetNativeBridgeMisuseForTests();

    await expect(mod.triggerHaptic("light")).resolves.toBeUndefined();
    await expect(mod.triggerHaptic("medium")).resolves.toBeUndefined();
    await expect(mod.triggerHaptic("heavy")).resolves.toBeUndefined();

    // Let the dynamic import + microtasks settle
    await Promise.resolve();
    await Promise.resolve();

    expect(reportMock).toHaveBeenCalledTimes(1);
    expect(reportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "native-bridge-misuse",
        message: expect.stringContaining("triggerHaptic"),
        context: expect.objectContaining({ url: expect.any(String) }),
      }),
    );
  });

  it("does NOT report misuse on native (Capacitor.isNativePlatform() === true)", async () => {
    (window as any).Capacitor = { isNativePlatform: () => true };
    (globalThis as any).Capacitor = (window as any).Capacitor;
    const mod = await freshModule();
    mod.__resetNativeBridgeMisuseForTests();
    expect(mod.safeIsCapacitor()).toBe(true);

    // Plugin import will fail in jsdom — that's fine, triggerHaptic must
    // swallow it and must NOT call the misuse reporter on native.
    await expect(mod.triggerHaptic("light")).resolves.toBeUndefined();
    await Promise.resolve();
    await Promise.resolve();

    expect(reportMock).not.toHaveBeenCalled();
  });
});
});

describe("reportNativeMisuseOnce fallback POST", () => {
  it("POSTs to /api/public/log-error with source/message/context when reporter import fails", async () => {
    vi.resetModules();
    // Force the dynamic import inside native-bridge to reject.
    vi.doMock("@/lib/error-reporter", () => {
      throw new Error("reporter chunk unavailable");
    });

    const mod = await import("@/lib/native-bridge");
    mod.__resetNativeBridgeMisuseForTests();

    await mod.triggerHaptic("light");
    // Wait for the rejected dynamic import to flow into .catch → fallbackPost
    await new Promise((r) => setTimeout(r, 0));
    await Promise.resolve();

    const post = fetchCalls.find((c) => c.url.includes("/api/public/log-error"));
    expect(post).toBeDefined();
    expect(post!.init.method).toBe("POST");
    expect((post!.init.headers as any)["content-type"]).toBe("application/json");
    expect(post!.init.keepalive).toBe(true);

    const body = JSON.parse(post!.init.body as string);
    expect(body.source).toBe("native-bridge-misuse");
    expect(body.message).toContain("triggerHaptic");
    expect(typeof body.url).toBe("string");
    expect(body.phase).toBe("native-bridge");

    vi.doUnmock("@/lib/error-reporter");
  });
});
