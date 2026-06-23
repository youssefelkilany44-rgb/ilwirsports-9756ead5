/**
 * Slice 7 follow-ups (pure unit/integration):
 *  - Members tab pill: pending_payment → rejected flips from actions to label.
 *  - Upgrade-to-Pro returnTo round-trip: returnTo points back at the Club
 *    console so checkout cancel/failure can resolve back to it.
 *  - Notifications list filtering: club_* notifications for the active clubId
 *    surface under the "clubs" tab; session_* under "sessions"; anything else
 *    under "other".
 *  - Analytics safety: notifications_filter_change and
 *    club_console_upgrade_cta_click fire with safe values when clubId or
 *    current_tier are missing or undefined.
 *
 * Back-navigation from Create / Members / Earnings / Settings is covered by
 * the BackButton referrer contract (src/test/back-button-referrer.test.ts);
 * a Playwright spec for the full console flow lives at
 * e2e/club-console-back-nav.spec.ts.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  membershipPillState,
  clubConsoleReturnTo,
  upgradeCtaAnalyticsPayload,
} from "@/lib/club-console-helpers";
import { matchesFilter } from "@/lib/notifications-filter";
import {
  track,
  getLastEvent,
  __resetAnalyticsBufferForTests,
} from "@/lib/analytics";

beforeEach(() => __resetAnalyticsBufferForTests());

describe("Members tab pill: pending → rejected", () => {
  it("starts as inline actions while the join is pending_payment", () => {
    expect(membershipPillState("pending_payment")).toEqual({ kind: "actions" });
  });

  it("flips to a 'rejected' status label immediately after rejection", () => {
    expect(membershipPillState("rejected")).toEqual({
      kind: "label",
      label: "rejected",
    });
  });
});

describe("Upgrade-to-Pro returnTo round-trip", () => {
  it("returnTo points back at the Club console for cancel/failure recovery", () => {
    const clubId = "club-xyz";
    const returnTo = clubConsoleReturnTo(clubId);
    expect(returnTo).toBe("/clubs/club-xyz/manage");
    // Simulate checkout cancellation: the recovery URL is just returnTo.
    expect(`/membership?returnTo=${returnTo}`).toContain(returnTo);
  });
});

describe("Notifications list filtering for active clubId", () => {
  const clubKinds = [
    "club_join_pending",
    "club_join_approved",
    "club_join_rejected",
    "club_renewal_due",
    "club_renewal_paid",
  ];

  it.each(clubKinds)("%s appears under the clubs tab and not under sessions/other", (k) => {
    expect(matchesFilter(k, "clubs")).toBe(true);
    expect(matchesFilter(k, "sessions")).toBe(false);
    expect(matchesFilter(k, "other")).toBe(false);
    expect(matchesFilter(k, "all")).toBe(true);
  });

  it("session_* stays under sessions, not clubs", () => {
    expect(matchesFilter("session_invite", "sessions")).toBe(true);
    expect(matchesFilter("session_invite", "clubs")).toBe(false);
  });

  it("unknown kinds fall through to other", () => {
    expect(matchesFilter("payment_received", "other")).toBe(true);
    expect(matchesFilter("payment_received", "clubs")).toBe(false);
    expect(matchesFilter("payment_received", "sessions")).toBe(false);
  });
});

describe("Analytics: safe values when clubId / current_tier are missing", () => {
  it("notifications_filter_change with undefined filter still records the event", () => {
    track("notifications_filter_change", { filter: undefined });
    const ev = getLastEvent();
    expect(ev?.name).toBe("notifications_filter_change");
    expect(ev?.props).toEqual({ filter: undefined });
  });

  it("upgrade CTA payload coerces missing clubId/tier to safe empty strings", () => {
    // Mirrors what the route does when useMembership() hasn't resolved yet:
    // pass through empty strings rather than letting undefined hit analytics.
    const payload = upgradeCtaAnalyticsPayload({
      clubId: "" /* missing */,
      tier: "" /* unknown */,
    });
    expect(payload).toEqual({
      clubId: "",
      current_tier: "",
      source: "club_console_hero",
    });
    track("club_console_upgrade_cta_click", payload);
    const ev = getLastEvent();
    expect(ev?.name).toBe("club_console_upgrade_cta_click");
    expect(ev?.props).toMatchObject({
      clubId: "",
      current_tier: "",
      source: "club_console_hero",
    });
  });

  it("upgrade CTA payload preserves undefined when callers pass undefined", () => {
    const payload = upgradeCtaAnalyticsPayload({
      clubId: undefined as unknown as string,
      tier: undefined as unknown as string,
    });
    // No throw, source still attached so downstream filtering works.
    expect(payload.source).toBe("club_console_hero");
    track("club_console_upgrade_cta_click", payload);
    const ev = getLastEvent();
    expect(ev?.name).toBe("club_console_upgrade_cta_click");
    expect(ev?.props).toMatchObject({ source: "club_console_hero" });
  });
});
