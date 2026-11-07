import { describe, expect, it } from "vitest";
import { MAIN_NAV_ITEMS, MAIN_NAV_TAB_COUNT, validateMainNavItems } from "@/lib/main-nav";

describe("main navigation source of truth", () => {
  it("contains the original seven primary player tabs; Arena stays on Home", () => {
    expect(MAIN_NAV_ITEMS.map((item) => item.label)).toEqual([
      "Home",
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
    expect(audit.count).toBe(7);
    expect(audit.paths).not.toContain('/arena');
    expect(audit.hasConnectTab).toBe(false);
    expect(audit.labels.join(" ")).not.toMatch(/connect/i);
    expect(audit.paths.join(" ")).not.toMatch(/connect/i);
  });
});
