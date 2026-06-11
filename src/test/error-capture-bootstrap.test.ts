// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Force the dynamic import of "@/lib/error-reporter" to fail so the fallback
// POST path is exercised — this mirrors a real pre-React module-init crash
// where the rich reporter chunk hasn't loaded yet.
vi.mock("@/lib/error-reporter", () => {
  throw new Error("reporter chunk unavailable");
});

type FetchCall = { url: string; init: RequestInit };
const fetchCalls: FetchCall[] = [];

async function loadFreshModule() {
  vi.resetModules();
  fetchCalls.length = 0;
  document.body.innerHTML = '<div id="root"></div>';
  document.querySelectorAll("#ilwir-bootstrap-error").forEach((n) => n.remove());
  // jsdom marks readyState "complete"; force "loading" to simulate module-init phase
  Object.defineProperty(document, "readyState", { configurable: true, value: "loading" });

  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    fetchCalls.push({ url: String(url), init });
    return new Response("ok", { status: 200 });
  }) as any;

  await import("@/lib/error-capture");
}

async function flushFallback() {
  // reportClient schedules a 1500ms safety-net postFallback
  await vi.advanceTimersByTimeAsync(1600);
}

describe("error-capture bootstrap overlay & fallback POST", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders the Reload app overlay and posts to /api/public/log-error on module-init error", async () => {
    await loadFreshModule();

    const err = new Error("boom-init");
    window.dispatchEvent(new ErrorEvent("error", { error: err, message: err.message }));

    await flushFallback();

    // Overlay rendered
    const overlay = document.getElementById("ilwir-bootstrap-error");
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain("Something went wrong");
    const btn = overlay!.querySelector<HTMLButtonElement>("#ilwir-bootstrap-reload");
    expect(btn).not.toBeNull();
    expect(btn!.textContent?.trim()).toBe("Reload app");

    // Reload button triggers location.reload()
    const reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, reload: reload },
    });
    btn!.click();
    expect(reload).toHaveBeenCalledTimes(1);

    // Fallback POST has expected shape
    const post = fetchCalls.find((c) => c.url.includes("/api/public/log-error"));
    expect(post).toBeDefined();
    expect(post!.init.method).toBe("POST");
    expect((post!.init.headers as any)["content-type"]).toBe("application/json");
    expect(post!.init.keepalive).toBe(true);
    const body = JSON.parse(post!.init.body as string);
    expect(body.message).toBe("boom-init");
    expect(body.source).toBe("module-init");
    expect(body.phase).toBe("module-init");
    expect(typeof body.stack).toBe("string");
    expect(typeof body.url).toBe("string");
    expect(typeof body.userAgent).toBe("string");
  });

  it("handles unhandledrejection during module init the same as a thrown error", async () => {
    await loadFreshModule();

    const reason = new Error("boom-reject");
    // jsdom lacks PromiseRejectionEvent in some versions; build a CustomEvent fallback
    const ev: any =
      typeof PromiseRejectionEvent !== "undefined"
        ? new PromiseRejectionEvent("unhandledrejection", {
            reason,
            promise: Promise.reject(reason).catch(() => {}) as any,
          })
        : Object.assign(new Event("unhandledrejection"), { reason });
    window.dispatchEvent(ev);

    await flushFallback();

    const overlay = document.getElementById("ilwir-bootstrap-error");
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain("Something went wrong");

    const post = fetchCalls.find((c) => c.url.includes("/api/public/log-error"));
    expect(post).toBeDefined();
    const body = JSON.parse(post!.init.body as string);
    expect(body.message).toBe("boom-reject");
    expect(body.source).toBe("module-init");
    expect(body.phase).toBe("module-init");
  });
});
