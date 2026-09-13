import { describe, expect, it, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  groupSectionsByActionTier,
  visibleSections,
} from "@/lib/club-section-order";
import { ClubActionTiersView } from "@/components/clubs/ClubActionTiersView";
import { useLocaleStore } from "@/lib/i18n";

/**
 * P3-D / S-C11f: club action tier accessible names must be localized —
 * screen readers must hear "Explore" / "Organize" / "Manage", never the
 * raw i18n key fallback.
 */
describe("club action tiers localized landmarks (P3-D / S-C11f)", () => {
  afterEach(() => {
    cleanup();
    useLocaleStore.setState({ locale: "en" });
  });

  it("renders each tier group with localized aria-label (en)", () => {
    useLocaleStore.setState({ locale: "en" });
    const slots = visibleSections({ authority: "owner", detail: true });
    const grouped = groupSectionsByActionTier(slots, "owner");

    const { getByRole, getAllByRole } = render(
      <ClubActionTiersView
        actionTiers={grouped}
        renderSection={(slot) => (
          <div key={slot.section.id} data-testid={`section-${slot.section.id}`}>
            {slot.section.id}
          </div>
        )}
      />,
    );

    const exploreGroup = getByRole("group", { name: "Explore" });
    const organizeGroup = getByRole("group", { name: "Organize" });
    const manageGroup = getByRole("group", { name: "Manage" });

    expect(exploreGroup).toBeInTheDocument();
    expect(exploreGroup).toHaveAttribute("aria-label", "Explore");
    expect(organizeGroup).toBeInTheDocument();
    expect(organizeGroup).toHaveAttribute("aria-label", "Organize");
    expect(manageGroup).toBeInTheDocument();
    expect(manageGroup).toHaveAttribute("aria-label", "Manage");

    // Negative control: no group may fall back to the raw i18n key
    const rawKeys = ["club.tier.explore", "club.tier.organize", "club.tier.manage"];
    for (const group of getAllByRole("group")) {
      expect(rawKeys).not.toContain(group.getAttribute("aria-label"));
    }
    expect(exploreGroup.getAttribute("aria-label")).not.toBe("club.tier.explore");
    expect(organizeGroup.getAttribute("aria-label")).not.toBe("club.tier.organize");
    expect(manageGroup.getAttribute("aria-label")).not.toBe("club.tier.manage");
  });
});
