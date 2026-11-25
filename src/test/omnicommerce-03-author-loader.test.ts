import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/article-author-profile.functions", () => ({ readPublicAuthorProfileFn: h.read }));
import { loadPublicAuthorProfile } from "@/lib/article-author-profile.loader";

beforeEach(() => {
  vi.useFakeTimers();
  h.read.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
describe("bounded public author reader", () => {
  it("returns the exact published profile and forwards only the lookup", async () => {
    const profile = { slug: "fixture-author", revision: 4 };
    h.read.mockResolvedValue(profile);
    expect(await loadPublicAuthorProfile({ slug: "fixture-author" })).toEqual({
      status: "published",
      profile,
    });
    expect(h.read).toHaveBeenCalledWith({ data: { slug: "fixture-author" } });
  });
  it("distinguishes a known absent profile from unavailable storage", async () => {
    h.read.mockResolvedValue(null);
    expect(await loadPublicAuthorProfile({ byline: "Fixture Author" })).toEqual({
      status: "absent",
      profile: null,
    });
  });
  it("reports storage failure without a fabricated successful public profile", async () => {
    h.read.mockRejectedValue(new Error("author_profile_storage_unavailable"));
    expect(await loadPublicAuthorProfile({ slug: "yusuf-hatem" })).toEqual({
      status: "unavailable",
      profile: null,
    });
  });
  it("bounds the optional profile lookup at750ms without claiming the request was aborted", async () => {
    h.read.mockReturnValue(new Promise(() => undefined));
    const result = loadPublicAuthorProfile({ slug: "fixture-author" });
    await vi.advanceTimersByTimeAsync(749);
    let settled = false;
    void result.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ status: "unavailable", profile: null });
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not substitute a late profile after the route has chosen its fallback", async () => {
    let resolve!: (value: unknown) => void;
    h.read.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const result = loadPublicAuthorProfile({ slug: "fixture-author" });
    await vi.advanceTimersByTimeAsync(750);
    resolve({ slug: "fixture-author", revision: 8 });
    await Promise.resolve();
    expect(await result).toEqual({ status: "unavailable", profile: null });
  });
  it("consumes a late rejected request after the deadline", async () => {
    let reject!: (value: unknown) => void;
    h.read.mockReturnValue(
      new Promise((_, fail) => {
        reject = fail;
      }),
    );
    const result = loadPublicAuthorProfile({ slug: "fixture-author" });
    await vi.advanceTimersByTimeAsync(750);
    reject(new Error("late failure"));
    await Promise.resolve();
    await Promise.resolve();
    expect(await result).toEqual({ status: "unavailable", profile: null });
  });
});
