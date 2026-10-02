/**
 * SSR deadline guard: during a DB overload, route loaders that await a hung
 * server function must resolve to their degraded value instead of holding
 * the edge request open until Cloudflare cancels it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hung = () => new Promise<never>(() => {});

vi.mock("@/lib/slug.functions", () => ({
  previewSessionBySlug: vi.fn(),
}));

import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { Route as SessionSlugRoute } from "@/routes/session.$slug";

describe("withDeadline", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("resolves the value when the promise settles in time and clears its timer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = withDeadline(Promise.resolve({ ok: 1 }), 1_000, null, "fast");
    await expect(out).resolves.toEqual({ ok: 1 });
    expect(vi.getTimerCount()).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("falls back on timeout without throwing and warns once with the label", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = withDeadline(hung(), 5_000, "fallback", "hung-loader");
    await vi.advanceTimersByTimeAsync(4_999);
    expect(warn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(out).resolves.toBe("fallback");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("hung-loader");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("propagates a rejection that happens before the deadline", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = withDeadline(Promise.reject(new Error("db down")), 5_000, null, "reject");
    await expect(out).rejects.toThrow("db down");
    expect(vi.getTimerCount()).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("swallows a rejection that arrives after the deadline (no unhandled rejection)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let reject!: (e: unknown) => void;
    const late = new Promise<string>((_, r) => (reject = r));
    const out = withDeadline(late, 100, "fb", "late");
    await vi.advanceTimersByTimeAsync(100);
    await expect(out).resolves.toBe("fb");
    reject(new Error("too late"));
    await Promise.resolve();
  });
});

describe("route loader under a hung server function", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("/session/$slug resolves to { preview: null } after the SSR deadline", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(previewSessionBySlug).mockImplementation(hung as never);
    const loader = (SessionSlugRoute.options as any).loader as (ctx: unknown) => Promise<unknown>;

    let settled: unknown = "pending";
    const p = loader({ params: { slug: "friday-futsal" } }).then((v) => (settled = v));

    await vi.advanceTimersByTimeAsync(SSR_LOADER_DEADLINE_MS - 1);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(settled).toEqual({ preview: null });

    // The degraded loader data still produces a valid (generic) head.
    const head = (SessionSlugRoute.options as any).head({
      params: { slug: "friday-futsal" },
      loaderData: settled,
    });
    expect(Array.isArray(head.meta)).toBe(true);
  });

  it("/session/$slug still returns the preview when the server fn answers in time", async () => {
    vi.mocked(previewSessionBySlug).mockResolvedValue({
      found: true,
      title: "Friday Futsal",
      startAt: "2026-10-03T12:00:00Z",
      endAt: null,
      venueName: "Arena",
      description: null,
      sportName: "Futsal",
      hostName: "Host",
    } as never);
    const loader = (SessionSlugRoute.options as any).loader as (ctx: unknown) => Promise<any>;
    const out = await loader({ params: { slug: "friday-futsal" } });
    expect(out.preview?.title).toBe("Friday Futsal");
    expect(vi.getTimerCount()).toBe(0);
  });
});
