import { describe, it, expect, vi } from "vitest";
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
    process.env.CRON_SECRET = "real_cron_secret";
    const req = new Request("https://example.com/api/public/hooks/season-close-scheduler", {
      method: "POST",
      headers: { Authorization: "Bearer wrong_token" },
    });
    const res = await handleSeasonCloseScheduler(req);
    expect(res.status).toBe(401);
  });
});
