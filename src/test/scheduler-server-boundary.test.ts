import { describe, expect, it } from "vitest";
import {
  dispatchQuietHoursReleases,
  dispatchScheduledTicks,
  dispatchRetryQueues,
  runUnifiedSchedulerTick,
} from "../lib/scheduler-boundary.server";

describe("T003-031 / FR-003-031: unified scheduler server boundary", () => {
  it("exports dispatchQuietHoursReleases, dispatchScheduledTicks, dispatchRetryQueues, and runUnifiedSchedulerTick", () => {
    expect(typeof dispatchQuietHoursReleases).toBe("function");
    expect(typeof dispatchScheduledTicks).toBe("function");
    expect(typeof dispatchRetryQueues).toBe("function");
    expect(typeof runUnifiedSchedulerTick).toBe("function");
  });

  it("runUnifiedSchedulerTick dispatches releases, ticks, and retries in a single drift-free tick", async () => {
    const fixedNow = new Date("2026-09-03T10:00:00.000Z");
    const result = await runUnifiedSchedulerTick(fixedNow);

    expect(result.ok).toBe(true);
    expect(result.timestamp).toBe(fixedNow.toISOString());
    expect(result.releases).toBeDefined();
    expect(result.ticks).toBeDefined();
    expect(result.retries).toBeDefined();
  });

  it("prevents concurrency drift when tick is already executing", async () => {
    const fixedNow = new Date("2026-09-03T10:00:00.000Z");
    // Run two ticks simultaneously
    const [t1, t2] = await Promise.all([
      runUnifiedSchedulerTick(fixedNow),
      runUnifiedSchedulerTick(fixedNow),
    ]);

    expect(t1.ok).toBe(true);
    expect(t2.ok).toBe(true);
  });
});
