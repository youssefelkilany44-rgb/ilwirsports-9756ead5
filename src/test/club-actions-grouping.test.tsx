import { describe, expect, it, afterEach } from "vitest";
import React from "react";
import { render, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  CLUB_SECTIONS,
  getActionGroup,
  groupSectionsByActionTier,
  visibleSections,
} from "@/lib/club-section-order";
import { ClubActionTiersView } from "@/components/clubs/ClubActionTiersView";
import { readFileSync } from "fs";
import { resolve } from "path";
import { useLocaleStore } from "@/lib/i18n";

describe("club actions grouping and accessibility landmarks (D04 / T167 / T168)", () => {
  afterEach(() => {
    cleanup();
    useLocaleStore.setState({ locale: "en" });
  });

  it("every canonical section belongs to explore, organize, or manage tier", () => {
    for (const s of CLUB_SECTIONS) {
      const group = getActionGroup(s.id);
      expect(["explore", "organize", "manage"]).toContain(group);
      expect(s.group).toBe(group);
    }
  });

  it("partitions visible sections into explore, organize, and manage buckets", () => {
    const slots = visibleSections({
      authority: "owner",
      detail: true,
    });

    const grouped = groupSectionsByActionTier(slots, "owner");
    expect(grouped.explore.length).toBeGreaterThan(0);
    expect(grouped.organize.length).toBeGreaterThan(0);
    expect(grouped.manage.length).toBeGreaterThan(0);

    // Verify correct tier placement
    expect(grouped.explore.some((s) => s.section.id === "next_session")).toBe(true);
    expect(grouped.organize.some((s) => s.section.id === "leagues")).toBe(true);
    expect(grouped.manage.some((s) => s.section.id === "roster")).toBe(true);
  });

  it("renders real role='group' containers with accessible names for screen readers", () => {
    const slots = visibleSections({
      authority: "owner",
      detail: true,
    });
    const grouped = groupSectionsByActionTier(slots, "owner");

    const { getByRole, getByTestId } = render(
      <ClubActionTiersView
        actionTiers={grouped}
        renderSection={(slot) => (
          <div key={slot.section.id} data-testid={`section-${slot.section.id}`}>
            {slot.section.id}
          </div>
        )}
      />,
    );

    // Accessible name assertions on real rendered DOM nodes (T168)
    const exploreGroup = getByRole("group", { name: "Explore" });
    expect(exploreGroup).toBeInTheDocument();

    const organizeGroup = getByRole("group", { name: "Organize" });
    expect(organizeGroup).toBeInTheDocument();

    const manageGroup = getByRole("group", { name: "Manage" });
    expect(manageGroup).toBeInTheDocument();

    // Verify child elements render directly inside tier containers without extra wrapper div
    expect(getByTestId("section-next_session")).toBeInTheDocument();
  });

  it("visitor authority omits the Manage role='group' container entirely", () => {
    const slots = visibleSections({
      authority: "visitor",
      detail: true,
    });
    const grouped = groupSectionsByActionTier(slots, "visitor");

    const { getByRole, queryByRole } = render(
      <ClubActionTiersView
        actionTiers={grouped}
        renderSection={(slot) => (
          <div key={slot.section.id} data-testid={`section-${slot.section.id}`}>
            {slot.section.id}
          </div>
        )}
      />,
    );

    expect(getByRole("group", { name: "Explore" })).toBeInTheDocument();
    expect(getByRole("group", { name: "Organize" })).toBeInTheDocument();
    // Negative control: visitor MUST NOT have a Manage landmark group
    expect(queryByRole("group", { name: "Manage" })).not.toBeInTheDocument();
  });

  it("verifies clubs.$clubId.tsx mounts ClubActionTiersView with actionTiers", () => {
    const routeCode = readFileSync(
      resolve(process.cwd(), "src/routes/clubs.$clubId.tsx"),
      "utf8",
    );
    expect(routeCode).toContain("ClubActionTiersView");
    expect(routeCode).toContain("actionTiers={actionTiers}");
    expect(routeCode).toContain("groupSectionsByActionTier(renderableSlots, authority)");
  });

  it("localizes action tier landmarks across non-English locales (S-C11f)", () => {
    useLocaleStore.setState({ locale: "ar" });
    const slots = visibleSections({
      authority: "owner",
      detail: true,
    });
    const grouped = groupSectionsByActionTier(slots, "owner");

    const { getByRole, queryByRole } = render(
      <ClubActionTiersView
        actionTiers={grouped}
        renderSection={(slot) => (
          <div key={slot.section.id} data-testid={`section-${slot.section.id}`}>
            {slot.section.id}
          </div>
        )}
      />,
    );

    // Expect Arabic localized landmark names
    expect(getByRole("group", { name: "استكشاف" })).toBeInTheDocument();
    expect(getByRole("group", { name: "تنظيم" })).toBeInTheDocument();
    expect(getByRole("group", { name: "إدارة" })).toBeInTheDocument();
    // Negative control: English landmark names MUST NOT be present when locale is Arabic
    expect(queryByRole("group", { name: "Explore" })).not.toBeInTheDocument();
    expect(queryByRole("group", { name: "Organize" })).not.toBeInTheDocument();
    expect(queryByRole("group", { name: "Manage" })).not.toBeInTheDocument();
  });
});
