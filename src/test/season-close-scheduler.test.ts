import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { handleSeasonCloseScheduler } from "@/routes/api/public/hooks/season-close-scheduler";

describe("season-close-scheduler public hook", () => {
  it("rejects non-POST requests with 405", async () => {
    const req = new Request("https://example.com/api/public/hooks/season-close-scheduler", {
      method: "GET",
    });
    const res = await handleSeasonCloseScheduler(req);
    expect(res.status).toBe(405);
  });

  it("rejects invalid or missing cron bearer token with 401", async () => {
    // No env var is involved any more: requireCronAuth reads the vault via the
    // get_cron_secret RPC, which is unavailable here, so the gate must fail closed.
    const req = new Request("https://example.com/api/public/hooks/season-close-scheduler", {
      method: "POST",
      headers: { Authorization: "Bearer wrong_token" },
    });
    const res = await handleSeasonCloseScheduler(req);
    expect(res.status).toBe(401);
  });
});

describe("season-close scheduler uses the canonical cron auth path", () => {
  it("verifies the bearer with requireCronAuth and holds no env-var secret", () => {
    const src = readFileSync(
      resolve(__dirname, "../routes/api/public/hooks/season-close-scheduler.ts"),
      "utf8",
    );
    // The secret must come from the vault (via requireCronAuth), never from an
    // environment variable — two sources can silently disagree, and the plain
    // !== comparison this replaced also leaked timing.
    expect(src).toContain("requireCronAuth(req)");
    expect(src).toContain('from "@/lib/cron-auth.server"');
    expect(src).not.toMatch(/process\.env\.[A-Z_]*CRON/);
  });
});
