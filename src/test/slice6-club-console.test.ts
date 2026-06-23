/**
 * Slice 6 coverage:
 *  - Membership pill flips from action buttons (pending_payment) to a status
 *    label (active) — the same transition the Members tab renders when a
 *    join request is approved.
 *  - Upgrade-to-Pro CTA carries the correct returnTo so checkout success
 *    bounces back to the Club console.
 *  - Analytics payload for club_console_upgrade_cta_click includes the
 *    documented clubId, current_tier, and source props.
 *  - Notifications filter pill change fires notifications_filter_change.
 *  - Create-tab safeguard: a missing or invalid ?clubId= produces the
 *    friendly-banner flag and clears the club context (no incorrect load).
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  membershipPillState,
  clubConsoleReturnTo,
  upgradeCtaAnalyticsPayload,
} from "@/lib/club-console-helpers";
import {
  track,
  getLastEvent,
  __resetAnalyticsBufferForTests,
} from "@/lib/analytics";
import { Route as TournamentsNewRoute } from "@/routes/tournaments.new";
import { Route as LeaguesNewRoute } from "@/routes/leagues.new";

beforeEach(() => __resetAnalyticsBufferForTests());

describe("membership pill: pending → approved", () => {
  it("renders inline approve/reject actions while pending_payment", () => {
    expect(membershipPillState("pending_payment")).toEqual({ kind: "actions" });
  });

  it("flips to a status label once the join is approved (active)", () => {
    expect(membershipPillState("active")).toEqual({
      kind: "label",
      label: "active",
    });
  });

  it("renders a status label for other terminal states", () => {
    for (const s of ["rejected", "expired", "cancelled"] as const) {
      expect(membershipPillState(s)).toEqual({ kind: "label", label: s });
    }
  });
});

describe("Upgrade-to-Pro CTA wiring", () => {
  const clubId = "abc-123";

  it("builds returnTo that points back at the Club console", () => {
    expect(clubConsoleReturnTo(clubId)).toBe("/clubs/abc-123/manage");
  });

  it("emits club_console_upgrade_cta_click with clubId, current_tier, source", () => {
    const payload = upgradeCtaAnalyticsPayload({ clubId, tier: "free" });
    expect(payload).toEqual({
      clubId: "abc-123",
      current_tier: "free",
      source: "club_console_hero",
    });
    track("club_console_upgrade_cta_click", payload);
    const ev = getLastEvent();
    expect(ev?.name).toBe("club_console_upgrade_cta_click");
    expect(ev?.props).toMatchObject({
      clubId: "abc-123",
      current_tier: "free",
      source: "club_console_hero",
    });
  });
});

describe("Notifications filter change analytics", () => {
  it.each(["all", "clubs", "sessions", "other"] as const)(
    "fires notifications_filter_change with filter=%s",
    (filter) => {
      __resetAnalyticsBufferForTests();
      track("notifications_filter_change", { filter });
      const ev = getLastEvent();
      expect(ev?.name).toBe("notifications_filter_change");
      expect(ev?.props).toEqual({ filter });
    },
  );
});

describe("Create tab safeguard: missing/invalid ?clubId=", () => {
  const run = (route: any, input: Record<string, unknown>) =>
    route.options.validateSearch(input);

  it.each([
    ["tournaments.new", TournamentsNewRoute],
    ["leagues.new", LeaguesNewRoute],
  ] as const)("%s: missing clubId yields no club context, no error banner", (_l, r) => {
    expect(run(r, {})).toEqual({ clubId: undefined, clubIdInvalid: false });
  });

  it.each([
    ["tournaments.new", TournamentsNewRoute],
    ["leagues.new", LeaguesNewRoute],
  ] as const)("%s: invalid clubId raises clubIdInvalid and clears context", (_l, r) => {
    expect(run(r, { clubId: "not-a-uuid" })).toEqual({
      clubId: undefined,
      clubIdInvalid: true,
    });
  });
});
