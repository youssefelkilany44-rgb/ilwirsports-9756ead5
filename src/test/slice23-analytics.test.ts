/**
 * Verifies analytics events fire from the user-tappable surfaces added in
 * Slice 2/3: the notifications filter pills + the club console upgrade CTA.
 * Tests target the analytics buffer directly — they don't render the route.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  track,
  getLastEvent,
  __resetAnalyticsBufferForTests,
} from "@/lib/analytics";

beforeEach(() => __resetAnalyticsBufferForTests());

describe("Slice 2/3 analytics events", () => {
  it("notifications_filter_change records the chosen filter", () => {
    track("notifications_filter_change", { filter: "clubs" });
    const ev = getLastEvent();
    expect(ev?.name).toBe("notifications_filter_change");
    expect(ev?.props).toEqual({ filter: "clubs" });
  });

  it("club_console_upgrade_cta_click records clubId, tier, source", () => {
    track("club_console_upgrade_cta_click", {
      clubId: "abc",
      current_tier: "free",
      source: "club_console_hero",
    });
    const ev = getLastEvent();
    expect(ev?.name).toBe("club_console_upgrade_cta_click");
    expect(ev?.props).toMatchObject({
      clubId: "abc",
      current_tier: "free",
      source: "club_console_hero",
    });
  });
});
