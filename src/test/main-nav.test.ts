import { describe, expect, it } from "vitest";
import { MAIN_NAV_ITEMS, MAIN_NAV_TAB_COUNT, validateMainNavItems } from "@/lib/main-nav";

describe("main navigation source of truth", () => {
  it("contains all eight primary player tabs including public Arena", () => {
    expect(MAIN_NAV_ITEMS.map((item) => item.label)).toEqual([
      "Home",
      "Arena",
      "Sessions",
      "Chats",
      "Clubs",
      "Deen",
      "Store",
      "Profile",
    ]);
    expect(MAIN_NAV_ITEMS).toHaveLength(MAIN_NAV_TAB_COUNT);
  });

  it("never exposes Connect as a primary tab", () => {
    const audit = validateMainNavItems();
    expect(audit.count).toBe(8);
    expect(audit.hasConnectTab).toBe(false);
    expect(audit.labels.join(" ")).not.toMatch(/connect/i);
    expect(audit.paths.join(" ")).not.toMatch(/connect/i);
  });
});
