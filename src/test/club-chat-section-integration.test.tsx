import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { render, cleanup, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  visibleSections,
  groupSectionsByActionTier,
  CLUB_SECTIONS,
} from "@/lib/club-section-order";
import { ClubChatSection } from "@/components/clubs/detail/ClubChatSection";

// Mock TanStack Link to render an anchor with target href
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children, ...props }: any) => {
    const href = to.replace("$clubId", params?.clubId ?? "");
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  },
}));

describe("P4 / Spec 002 C-01/C-02: Club Chat Section & Order Integration", () => {
  afterEach(() => {
    cleanup();
  });

  describe("Canonical Order and Dynamic Live Source", () => {
    it("declares club_chat as live with member minAuthority at canonical position 11 in organize group", () => {
      const def = CLUB_SECTIONS.find((s) => s.id === "club_chat");
      expect(def).toBeDefined();
      expect(def?.position).toBe(11);
      expect(def?.source).toBe("live");
      expect(def?.minAuthority).toBe("member");
      expect(def?.group).toBe("organize");
    });

    it("surfaces club_chat as 'ready' for active members, owners, and admins", () => {
      const memberSlots = visibleSections({ authority: "member", detail: true });
      const memberChat = memberSlots.find((s) => s.section.id === "club_chat");
      expect(memberChat?.state).toBe("ready");
      expect(memberChat?.reason).toBeNull();

      const ownerSlots = visibleSections({ authority: "owner", detail: true });
      const ownerChat = ownerSlots.find((s) => s.section.id === "club_chat");
      expect(ownerChat?.state).toBe("ready");

      const adminSlots = visibleSections({ authority: "admin", detail: true });
      const adminChat = adminSlots.find((s) => s.section.id === "club_chat");
      expect(adminChat?.state).toBe("ready");
    });

    it("negative control: hides club_chat for non-members and visitors (zero-leak)", () => {
      const visitorSlots = visibleSections({ authority: "visitor", detail: true });
      const visitorChat = visitorSlots.find((s) => s.section.id === "club_chat");
      expect(visitorChat?.state).toBe("hidden");

      const indetSlots = visibleSections({ authority: "indeterminate", detail: true });
      const indetChat = indetSlots.find((s) => s.section.id === "club_chat");
      expect(indetChat?.state).toBe("hidden");
    });

    it("partitions club_chat into organize tier", () => {
      const memberSlots = visibleSections({ authority: "member", detail: true });
      const tiers = groupSectionsByActionTier(memberSlots, "member");
      expect(tiers.organize.some((s) => s.section.id === "club_chat")).toBe(true);
      expect(tiers.explore.some((s) => s.section.id === "club_chat")).toBe(false);
      expect(tiers.manage.some((s) => s.section.id === "club_chat")).toBe(false);
    });
  });

  describe("ClubChatSection Component", () => {
    it("renders ready state with title, description, and link to /clubs/$clubId/chat", () => {
      const { getByTestId, getByText, getAllByText } = render(
        <ClubChatSection
          clubId="c_alpha_1"
          authority="member"
          state="ready"
        />
      );

      const section = getByTestId("club-chat-section");
      expect(section).toBeInTheDocument();
      // Dual headings: SectionStateView h2 and card h3
      expect(getAllByText("Club Chat").length).toBe(2);
      expect(getByText("Connect and discuss with fellow club members")).toBeInTheDocument();

      const openBtn = getByTestId("open-club-chat-btn");
      expect(openBtn).toBeInTheDocument();
      expect(openBtn).toHaveAttribute("href", "/clubs/c_alpha_1/chat");
      expect(openBtn).toHaveTextContent("Open Chat");
    });

    it("renders restricted state when chat is disabled or member is restricted", () => {
      const { queryByTestId, getByText } = render(
        <ClubChatSection
          clubId="c_alpha_1"
          authority="member"
          state="unavailable"
          reason="restricted"
        />
      );

      expect(queryByTestId("club-chat-section")).not.toBeInTheDocument();
      expect(getByText("Restricted access")).toBeInTheDocument();
      expect(getByText("You do not have permission to view this content.")).toBeInTheDocument();
    });

    it("renders failed state and calls onRetry when retry button is tapped", () => {
      const onRetry = vi.fn();
      const { getByRole, getByText } = render(
        <ClubChatSection
          clubId="c_alpha_1"
          authority="member"
          state="unavailable"
          reason="failed"
          onRetry={onRetry}
        />
      );

      const alertBox = getByRole("alert");
      expect(alertBox).toBeInTheDocument();
      expect(getByText("Couldn't load this section")).toBeInTheDocument();

      const retryBtn = getByText("Retry");
      fireEvent.click(retryBtn);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });
  });
});
