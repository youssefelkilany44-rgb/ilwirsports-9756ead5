import { describe, it, expect, vi } from "vitest";
import { runArticleHeroJob, type HeroJobDeps } from "@/lib/article-hero-job.server";

const png = btoa(String.fromCharCode(137, 80, 78, 71, ...Array(24).fill(0)));
function setup(): HeroJobDeps {
  return {
    apiKey: "mock-key",
    fetch: vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: png }] })),
    isCurrent: vi.fn().mockResolvedValue(true),
    upload: vi.fn().mockResolvedValue("https://images.example/hero.png"),
    finish: vi.fn().mockResolvedValue(true),
  };
}
describe("Spec036 N15 hero work", () => {
  it("preserves Cloudflare native fetch receiver rather than invoking it on deps", async () => {
    const d = setup();
    d.fetch = vi.fn(function (this: unknown) {
      if (this !== globalThis) throw new TypeError("Illegal invocation: function called with incorrect this reference");
      return Promise.resolve(Response.json({ data: [{ b64_json: png }] }));
    }) as typeof fetch;
    expect(await runArticleHeroJob("mock", "low", d)).toBe("completed");
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });
  it("awaits storage and final fenced completion", async () => {
    const d = setup();
    expect(await runArticleHeroJob("mock", "low", d)).toBe("completed");
    expect(d.finish).toHaveBeenCalledWith("completed", null, "https://images.example/hero.png");
  });
  it("fails missing configuration without calling the provider", async () => {
    const d = setup();
    d.apiKey = undefined;
    expect(await runArticleHeroJob("mock", "low", d)).toBe("failed");
    expect(d.fetch).not.toHaveBeenCalled();
  });
  it("persists provider failure without retrying denied calls", async () => {
    const d = setup();
    d.fetch = vi.fn().mockResolvedValue(new Response("denied", { status: 403 }));
    expect(await runArticleHeroJob("mock", "low", d)).toBe("failed");
    expect(d.fetch).toHaveBeenCalledTimes(1);
    expect(d.upload).not.toHaveBeenCalled();
  });
  it("rejects an empty image response", async () => {
    const d = setup();
    d.fetch = vi.fn().mockResolvedValue(Response.json({ data: [] }));
    expect(await runArticleHeroJob("mock", "low", d)).toBe("failed");
    expect(d.upload).not.toHaveBeenCalled();
  });
  it("does not start a cancelled or superseded lease", async () => {
    const d = setup();
    d.isCurrent = vi.fn().mockResolvedValue(false);
    expect(await runArticleHeroJob("mock", "low", d)).toBe("superseded");
    expect(d.fetch).not.toHaveBeenCalled();
  });
  it("stale retry fences the old request before upload", async () => {
    const d = setup();
    d.isCurrent = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await runArticleHeroJob("mock", "low", d)).toBe("superseded");
    expect(d.upload).not.toHaveBeenCalled();
    expect(d.finish).not.toHaveBeenCalled();
  });
  it("records upload failure and permits a fresh explicit retry", async () => {
    const d = setup();
    d.upload = vi.fn().mockRejectedValue(new Error("Storage unavailable"));
    expect(await runArticleHeroJob("mock", "low", d)).toBe("failed");
    expect(await runArticleHeroJob("mock", "low", setup())).toBe("completed");
  });
  it("does not swallow failed status persistence", async () => {
    const d = setup();
    d.finish = vi.fn().mockRejectedValue(new Error("write failed"));
    await expect(runArticleHeroJob("mock", "low", d)).rejects.toThrow("write failed");
  });
});
