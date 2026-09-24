import { describe, expect, it, beforeEach } from "vitest";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit.server";

describe("guest endpoint rate limiting", () => {
  beforeEach(() => resetRateLimit());

  it("allows requests under the limit", () => {
    const r = checkRateLimit("test:key", { limit: 3, windowMs: 60_000 });
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(2);
  });

  it("blocks requests over the limit", () => {
    checkRateLimit("test:key", { limit: 2, windowMs: 60_000 });
    checkRateLimit("test:key", { limit: 2, windowMs: 60_000 });
    const r = checkRateLimit("test:key", { limit: 2, windowMs: 60_000 });
    expect(r.ok).toBe(false);
    expect(r.remaining).toBe(0);
    expect(r.retryAfterMs).toBeGreaterThan(0);
  });

  it("tracks keys independently", () => {
    checkRateLimit("test:a", { limit: 1, windowMs: 60_000 });
    const b = checkRateLimit("test:b", { limit: 1, windowMs: 60_000 });
    expect(b.ok).toBe(true);
  });

  it("guest-checkout functions import rate limiting", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync("src/lib/guest-checkout.functions.ts", "utf8"),
    );
    expect(src).toContain("checkRateLimit");
    expect(src).toContain("rate-limit.server");
  });

  it("store-health diagnostic accepts 206 partial content", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync("src/lib/store-health.server.ts", "utf8"),
    );
    expect(src).toContain("status === 206");
    expect(src).not.toMatch(/catalogue\.status === 200 &&/);
  });

  it("store-admin orders queries are bounded", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync("src/lib/store-admin.functions.ts", "utf8"),
    );
    const ordersBlock = src.match(/from\("orders"\)[\s\S]{0,200}limit\(/g);
    expect(ordersBlock).toBeTruthy();
  });
});
