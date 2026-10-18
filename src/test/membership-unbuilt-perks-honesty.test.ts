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

// Disposition (021 T049): the badge and the Open link moved out of the overview into the shared PerkAvailability
// renderer, so the markup pins now read that file. The overview must hand every unlocked perk to the renderer.
const RENDERER = path.resolve("src/components/membership/PerkAvailability.tsx");

describe("/membership/overview honours UNBUILT_PERKS", () => {
  const src = fs.readFileSync(ROUTE, "utf8");
  const renderer = fs.readFileSync(RENDERER, "utf8");

  it("hands every unlocked perk to the shared renderer, which owns the unbuilt check", () => {
    expect(src).toMatch(/import \{ PerkAvailability \} from "@\/components\/membership\/PerkAvailability"/);
    expect(src).toMatch(/<PerkAvailability perk=\{g\.key\}/);
    expect(renderer).toMatch(/isPerkUnbuilt\(perk\)/);
  });

  it("renders an explicit Coming soon marker", () => {
    expect(renderer).toMatch(/data-testid="perk-coming-soon"/);
    expect(renderer).toMatch(/Coming soon/);
  });

  it("does not offer an Open link to an unbuilt perk", () => {
    // The unbuilt branch returns before the link branch, so unbuilt wins.
    const badgeAt = renderer.indexOf("PerkComingSoonBadge />");
    const linkAt = renderer.indexOf("Open <ArrowRight");
    expect(badgeAt).toBeGreaterThan(-1);
    expect(linkAt).toBeGreaterThan(-1);
    expect(badgeAt).toBeLessThan(linkAt);
  });
});
