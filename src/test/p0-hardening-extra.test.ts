/**
 * P0 Hardening — extra regression tests.
 *
 * Covers:
 *   7.1  media upload stalled → 60s timeout marks failed + reportClientError.
 *   9.1  pre-React module-init crash → captured & retrievable.
 *   9.1  start.ts imports ./lib/error-capture BEFORE any router/react import.
 *   SW   /api/public/sw-error route module exports a POST handler.
 *   ADMIN no bare console.* in src/lib/admin/*.functions.ts (regression grep).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const reportMock = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/error-reporter", () => ({
  reportClientError: reportMock,
  normalizeStack: (s: string | null | undefined) => s ?? "",
}));

// Force PRIVATE-bucket path so we exercise createSignedUploadUrl (which we stall).
const stalledSignedUrl = vi.fn(() => new Promise(() => {})); // never resolves
vi.mock("@/lib/storage.functions", () => ({
  createSignedUploadUrl: stalledSignedUrl,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    storage: {
      from: () => ({ upload: vi.fn(), getPublicUrl: () => ({ data: { publicUrl: "" } }) }),
    },
  },
}));

beforeEach(() => {
  reportMock.mockClear();
  stalledSignedUrl.mockClear();
});

// =======================================================================
// 7.1 — stalled media upload hits 60s timeout, surfaces failure + retry UI
// =======================================================================
describe("P0/7.1 media upload stalls past 60s", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks status=error, exposes error message, and calls reportClientError", async () => {
    vi.useFakeTimers();
    const { useMediaUpload } = await import("@/hooks/use-media-upload");
    const { result } = renderHook(() => useMediaUpload());

    const file = new File([new Uint8Array(1024)], "x.jpg", { type: "image/jpeg" });
    let rejected: unknown;
    act(() => {
      result.current
        .upload({ bucket: "chat-media", path: "u/x.jpg", file })
        .catch((e) => (rejected = e));
    });

    // 3 attempts × (60s timeout + backoff 400ms, then 1200ms)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000); // attempt 1
      await vi.advanceTimersByTimeAsync(400); // backoff
      await vi.advanceTimersByTimeAsync(60_000); // attempt 2
      await vi.advanceTimersByTimeAsync(1200); // backoff
      await vi.advanceTimersByTimeAsync(60_000); // attempt 3
    });
    // settle microtasks for the dynamic import of error-reporter
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatch(/timed out|Upload/i);
    expect(rejected).toBeInstanceOf(Error);
    expect(reportMock).toHaveBeenCalledWith(expect.objectContaining({ source: "media-upload" }));
    // reset() restores idle so the "tap to retry" UI is reachable
    act(() => result.current.reset());
    expect(result.current.status).toBe("idle");
  }, 20_000);
});

// =======================================================================
// 9.1 — pre-React module-init capture pathway
// =======================================================================
describe("P0/9.1 pre-React module-init crash", () => {
  it("error-capture buffers errors fired before React mounts", async () => {
    const mod = await import("@/lib/error-capture");
    const synth = new Error("module-init-boom");
    // Simulate a crash thrown during top-level module evaluation, before
    // React has mounted — the global ErrorEvent listener installed by
    // error-capture must catch and buffer it.
    globalThis.dispatchEvent(new ErrorEvent("error", { error: synth }));
    expect(mod.consumeLastCapturedError()).toBe(synth);
  });

  it("src/start.ts imports ./lib/error-capture FIRST (before any other import)", () => {
    const src = readFileSync(join(process.cwd(), "src/start.ts"), "utf8");
    const lines = src.split("\n");
    const firstImport = lines.findIndex((l) => /^\s*import\s/.test(l));
    expect(firstImport).toBeGreaterThanOrEqual(0);
    expect(lines[firstImport]).toMatch(/["']\.\/lib\/error-capture["']/);
  });
});

// =======================================================================
// SW — /api/public/sw-error route handler exists
// =======================================================================
describe("firebase-sw error ingestion route", () => {
  it("exports a POST handler at /api/public/sw-error", async () => {
    const mod = await import("@/routes/api.public.sw-error");
    // Route module exposes Route; verify the POST handler is wired.
    const handler = (mod as { Route: { options: { server: { handlers: { POST: unknown } } } } })
      .Route.options.server.handlers.POST;
    expect(typeof handler).toBe("function");
  });
});

// =======================================================================
// ADMIN — no bare console.* in src/lib/admin/*.functions.ts
// =======================================================================
describe("admin functions: no bare console.* (use reportServerError)", () => {
  it("greps clean", () => {
    const dir = join(process.cwd(), "src/lib/admin");
    const files = readdirSync(dir).filter((f) => f.endsWith(".functions.ts"));
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      // Strip line comments + block comments so doc references don't trip us.
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      if (/\bconsole\.(log|warn|error|info|debug)\s*\(/.test(stripped)) {
        offenders.push(f);
      }
    }
    expect(offenders).toEqual([]);
  });
});
