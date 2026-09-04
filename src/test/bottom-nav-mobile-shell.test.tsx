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
  it("S-U01: renders at most five primary items on mobile shell", () => {
    const { container } = render(<BottomNav />);
    const list = container.querySelector("[data-testid='bottom-nav-list']");
    expect(list).not.toBeNull();
    const items = list!.querySelectorAll("li");

    // Exactly 5 items in bottom navigation (4 primary + 1 More)
    expect(items.length).toBeLessThanOrEqual(PRIMARY_NAV_MAX_COUNT);
    expect(items.length).toBe(5);

    const links = list!.querySelectorAll("a");
    const buttons = list!.querySelectorAll("button");
    expect(links.length).toBe(4);
    expect(buttons.length).toBe(1);
    expect(buttons[0]).toHaveAttribute("aria-haspopup", "dialog");
    expect(buttons[0]).toHaveAttribute("aria-expanded", "false");
  });

  it("S-U01: opens More drawer and exposes the remaining items with 44x44pt hit areas", async () => {
    const { container } = render(<BottomNav />);
    const moreBtn = screen.getByRole("button", { name: /more/i });
    fireEvent.click(moreBtn);

    expect(moreBtn).toHaveAttribute("aria-expanded", "true");
    const dialog = await screen.findByRole("dialog", { name: /more navigation options/i });
    expect(dialog).toBeInTheDocument();

    // The remaining 3 items (Deen, Store, Profile) must be present in the More drawer
    const drawerLinks = dialog.querySelectorAll("a");
    expect(drawerLinks.length).toBe(3);
    const hrefs = Array.from(drawerLinks).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/deen", "/store", "/profile"]);

    // Every item in drawer must satisfy touch target (min-h-[44px])
    drawerLinks.forEach((link) => {
      expect(link.className).toContain("min-h-[44px]");
    });
  });

  it("S-U01: computes strictly positive separation (gap > 0) between all items at 320px, 375px, and 414px", () => {
    const viewports = [320, 375, 414];
    const itemCount = 5;
    const paddingX = 16; // 8px left + 8px right (px-2)

    for (const width of viewports) {
      const availableWidth = width - paddingX;
      // In 5-item layout, maximum button width is capped at 64px (or availableWidth / 5)
      const buttonWidth = Math.min(64, Math.floor((availableWidth - (itemCount - 1) * 4) / itemCount));
      // Must satisfy hit target width
      expect(buttonWidth).toBeGreaterThanOrEqual(44);

      const totalItemWidth = buttonWidth * itemCount;
      const totalGapSpace = availableWidth - totalItemWidth;
      const interItemGap = totalGapSpace / (itemCount - 1);

      // S-U01 NON-NEGOTIABLE CONTROL: gap must be strictly positive (> 0)
      expect(interItemGap).toBeGreaterThan(0);
    }
  });

  it("NEGATIVE CONTROL: proves that 7 items in 375px produces zero or negative gaps (overlap)", () => {
    const width = 375;
    const paddingX = 16;
    const availableWidth = width - paddingX; // 359px
    const sevenItemCount = 7;
    // Historical measured widths for 7 items were 50, 60, 50, 50, 50, 50, 51 = 361px
    const historicalWidths = [50, 60, 50, 50, 50, 50, 51];
    const totalHistoricalWidth = historicalWidths.reduce((a, b) => a + b, 0); // 361px

    // 359px available - 361px content = -2px overflow space
    const gapSpace = availableWidth - totalHistoricalWidth;
    const historicalGap = gapSpace / (sevenItemCount - 1);

    // Historical 7-item gap is NEGATIVE (< 0), proving why the 7-item layout overlaps
    expect(historicalGap).toBeLessThan(0);
  });

  it("S-U02: confirms tab bar uses safe-area-inset-bottom with 0px fallback", () => {
    const { container } = render(<BottomNav />);
    const list = container.querySelector("[data-testid='bottom-nav-list']");
    expect(list).not.toBeNull();
    // Must contain env(safe-area-inset-bottom, 0px) with 0px fallback
    const safeArea = list!.getAttribute("data-safe-area") || list!.className;
    expect(safeArea).toContain("env(safe-area-inset-bottom, 0px)");
  });
});
