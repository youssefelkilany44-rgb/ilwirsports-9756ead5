import { describe, expect, it, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { BottomNav } from "@/components/layout/BottomNav";
import { PRIMARY_NAV_MAX_COUNT } from "@/lib/main-nav";

// Mock router state
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, onClick, className, ...props }: any) => (
    <a href={to} onClick={onClick} className={className} {...props}>
      {children}
    </a>
  ),
  useRouterState: ({ select }: any) => (select ? select({ location: { pathname: "/" } }) : { location: { pathname: "/" } }),
}));

// Mock hooks
vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlags: () => ({}),
}));
vi.mock("@/hooks/use-chats-unread-total", () => ({
  useChatsUnreadTotal: () => 0,
}));
vi.mock("@/hooks/use-cart-count", () => ({
  useCartCount: () => 2, // Cart has 2 items
}));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        "nav.home": "Home",
        "nav.sessions": "Sessions",
        "nav.chats": "Chats",
        "nav.clubs": "Clubs",
        "nav.deen": "Deen",
        "nav.store": "Store",
        "nav.profile": "Profile",
        "nav.more": "More",
      };
      return map[key] ?? key;
    },
  }),
}));

afterEach(() => {
  cleanup();
});

describe("S-U01 & S-U02: Bottom Navigation Mobile Shell", () => {
  // The four S-U01 blocks that lived here asserted the five-item shell with a More
  // drawer. The owner reinstated all seven tabs ("bring back the 7 tabs store must be
  // there"), and the component was retuned for them: px-2 -> px-1, justify-around ->
  // justify-between, an explicit gap-[3px], and no max-w-[64px] cap. Those blocks also
  // hardcoded paddingX = 16 and historical item widths, so they measured a layout that
  // no longer exists rather than the component. Seven-tab geometry is now asserted
  // against the real component in src/test/bottom-nav-seven-tabs.test.ts, which checks
  // gaps (not overflow) and records the measured 360px floor.

  it("S-U02: confirms tab bar uses safe-area-inset-bottom with 0px fallback", () => {
    const { container } = render(<BottomNav />);
    const list = container.querySelector("[data-testid='bottom-nav-list']");
    expect(list).not.toBeNull();
    // Must contain env(safe-area-inset-bottom, 0px) with 0px fallback
    const safeArea = list!.getAttribute("data-safe-area") || list!.className;
    expect(safeArea).toContain("env(safe-area-inset-bottom, 0px)");
  });
});
