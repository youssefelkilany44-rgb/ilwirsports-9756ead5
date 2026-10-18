// 021 T049 / FR-031 — perk truth. Behaviour: the classification the membership pages read. An unbuilt perk is never
// presented as working; a built perk is never presented as coming soon. The five host-ranking perks stay unbuilt.
import { describe, expect, it } from "vitest";
import { hasPerk, isPerkUnbuilt, UNBUILT_PERKS, type PerkKey } from "@/lib/membership-perks";

const HOST_RANKING: PerkKey[] = [
  "host.featured",
  "host.spotlight7d",
  "host.proTools",
  "host.topOfSessions",
  "host.topOfHome",
] as PerkKey[];

describe("021 T049 unbuilt perks stay unbuilt", () => {
  it.each(HOST_RANKING)("%s is classified unbuilt", (perk) => {
    expect(isPerkUnbuilt(perk)).toBe(true);
    expect(UNBUILT_PERKS.has(perk)).toBe(true);
  });

  it("the companion voices, custom theming and VIP perks are unbuilt too", () => {
    for (const perk of ["voices.all", "themes.custom", "vip"] as PerkKey[]) {
      expect(isPerkUnbuilt(perk)).toBe(true);
    }
  });
});

describe("021 T049 built perks are never shown as coming soon", () => {
  it.each(["boost.24hMonthly", "boost.7dMonthly", "store.earlyAccess72h", "store.freeShipping"] as PerkKey[])(
    "%s is not unbuilt",
    (perk) => {
      expect(isPerkUnbuilt(perk)).toBe(false);
    },
  );

  it("a built perk is granted by its tier, so the page can offer it", () => {
    expect(hasPerk("elite", "boost.7dMonthly" as PerkKey)).toBe(true);
    expect(hasPerk("free", "boost.7dMonthly" as PerkKey)).toBe(false);
  });
});
