/**
 * A membership page must never advertise a perk the product cannot deliver.
 *
 * `membership-perks.ts` keeps UNBUILT_PERKS precisely so marketing surfaces can
 * label those perks "Coming soon". Until this test existed, NOTHING consumed
 * `isPerkUnbuilt` — /membership/overview listed host.featured, host.spotlight7d,
 * host.proTools, host.topOfSessions and host.topOfHome as working benefits with
 * an "Open" link, which is the exact mis-selling UNBUILT_PERKS was added to stop.
 *
 * Two layers, because either alone is weak:
 *  1. the perk module's own classification (behaviour, real function calls)
 *  2. the route actually consuming it (source assertion, so a future edit that
 *     drops the badge fails loudly)
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { isPerkUnbuilt, UNBUILT_PERKS } from "@/lib/membership-perks";

const ROUTE = path.resolve("src/routes/membership.overview.tsx");

describe("UNBUILT_PERKS classification", () => {
  it("classifies the host-discovery perks the page used to advertise as unbuilt", () => {
    for (const perk of [
      "host.featured",
      "host.spotlight7d",
      "host.proTools",
      "host.topOfSessions",
      "host.topOfHome",
      "vip",
      "themes.custom",
      "support.priority",
      "missions.membersOnly",
      "voices.all",
      "leagues.coachTools",
      "clubs.featured",
    ] as const) {
      expect(isPerkUnbuilt(perk), `${perk} must be unbuilt`).toBe(true);
    }
  });

  it("treats the shipped store and boost perks as BUILT", () => {
    // These have real server gates today; labelling them "Coming soon" would be
    // the opposite error.
    for (const perk of [
      "store.discount5",
      "store.discount10",
      "store.freeShipping",
      "store.earlyAccess48h",
      "store.earlyAccess72h",
      "boost.24hMonthly",
      "boost.7dMonthly",
    ] as const) {
      expect(isPerkUnbuilt(perk), `${perk} must be built`).toBe(false);
    }
  });

  it("keeps the unbuilt set non-empty so the guard has something to protect", () => {
    expect(UNBUILT_PERKS.size).toBeGreaterThan(0);
  });
});

describe("/membership/overview honours UNBUILT_PERKS", () => {
  const src = fs.readFileSync(ROUTE, "utf8");

  it("imports and calls isPerkUnbuilt", () => {
    expect(src).toMatch(/isPerkUnbuilt/);
    expect(src).toMatch(/unbuilt:\s*isPerkUnbuilt\(/);
  });

  it("renders an explicit Coming soon marker", () => {
    expect(src).toMatch(/data-testid="perk-coming-soon"/);
    expect(src).toMatch(/Coming soon/);
  });

  it("does not offer an Open link to an unbuilt perk", () => {
    // The badge branch must come before the link branch, so unbuilt wins.
    const badgeAt = src.indexOf('data-testid="perk-coming-soon"');
    const linkAt = src.indexOf("Open <ArrowRight");
    expect(badgeAt).toBeGreaterThan(-1);
    expect(linkAt).toBeGreaterThan(-1);
    expect(badgeAt).toBeLessThan(linkAt);
  });
});
