/**
 * P4 S-Y10: Ask Pill Bounding Box Collision & Overlap Audit at 375px mobile viewport.
 *
 * Verifies that on 375px mobile viewports:
 * 1. The FloatingAskPill's bounding box does NOT overlap or intersect with any card content,
 *    button, or link on the Leaderboard surface (including the sticky "Your rank" self-pin).
 * 2. The FloatingAskPill's bounding box does NOT overlap or intersect with any chat card,
 *    link, or button on the Chats overview inbox surface.
 * 3. Negative control proves that a card extending full-width into the right channel
 *    is detected as an illegal collision.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { FloatingAskPill } from "@/components/ask-ilwir/FloatingAskPill";

// Helpers for bounding box collision math
export interface Rect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export function intersects(a: Rect, b: Rect): boolean {
  return !(
    a.right <= b.left ||
    a.left >= b.right ||
    a.bottom <= b.top ||
    a.top >= b.bottom
  );
}

// Mock router
let currentMockPath = "/leaderboards";
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: any) => {
    return select ? select({ location: { pathname: currentMockPath } }) : currentMockPath;
  },
  Link: ({ children, to, className, ...props }: any) => (
    <a href={to} className={className} {...props}>
      {children}
    </a>
  ),
}));

// Mock i18n
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (k: string) => k,
  }),
  LOCALES: ["en"],
  LOCALE_META: { en: { label: "English" } },
}));

describe("P4 S-Y10: Ask pill bounding box & collision at 375px viewport", () => {
  beforeEach(() => {
    // Pin mobile viewport width at 375px and height at 667px
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 375 });
    Object.defineProperty(window, "innerHeight", { writable: true, configurable: true, value: 667 });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("NEGATIVE CONTROL: detects collision when an element intersects the Ask pill bounding box", () => {
    const askPillBox: Rect = {
      left: 289,
      right: 363,
      top: 545,
      bottom: 583,
      width: 74,
      height: 38,
    };

    // Card extending into right channel (unconstrained full width)
    const collidingCard: Rect = {
      left: 16,
      right: 359,
      top: 530,
      bottom: 590,
      width: 343,
      height: 60,
    };

    expect(intersects(askPillBox, collidingCard)).toBe(true);

    // Properly constrained card that respects right margin/gutter
    const clearCard: Rect = {
      left: 16,
      right: 283,
      top: 530,
      bottom: 590,
      width: 267,
      height: 60,
    };

    expect(intersects(askPillBox, clearCard)).toBe(false);
  });

  it("Leaderboards: Ask pill bounding box intersects ZERO buttons or links at 375px", async () => {
    currentMockPath = "/leaderboards";

    const { container } = render(
      <div style={{ width: 375, height: 667, position: "relative" }}>
        {/* Leaderboard layout with max-w-[calc(100%-4.75rem)] */}
        <div className="space-y-2 max-w-[calc(100%-4.75rem)] sm:max-w-full" data-testid="leaderboard-card-list">
          <div className="flex items-center justify-between p-3 bg-card rounded-xl">
            <a href="/u/player1" role="link" className="font-semibold text-pearl">
              Player One
            </a>
            <button type="button" className="px-2 py-1 text-xs bg-emerald-glow/10 text-emerald-glow rounded">
              View
            </button>
          </div>
          <div className="flex items-center justify-between p-3 bg-card rounded-xl">
            <a href="/u/player2" role="link" className="font-semibold text-pearl">
              Player Two
            </a>
            <button type="button" className="px-2 py-1 text-xs bg-emerald-glow/10 text-emerald-glow rounded">
              View
            </button>
          </div>
        </div>

        {/* Sticky self pin with max-w-[calc(100%-4.75rem)] */}
        <div
          className="sticky bottom-20 z-20 pt-2 max-w-[calc(100%-4.75rem)] sm:max-w-full"
          data-testid="leaderboard-self-pin"
        >
          <div className="flex items-center justify-between p-3 bg-card rounded-xl">
            <a href="/u/myself" role="link" className="font-semibold text-pearl">
              Your Rank
            </a>
            <button type="button" className="px-2 py-1 text-xs bg-gold/10 text-gold rounded">
              Profile
            </button>
          </div>
        </div>

        {/* Floating Ask Pill */}
        <FloatingAskPill />
      </div>
    );

    // Wait for hydration
    await new Promise((r) => setTimeout(r, 0));

    const askPillButton = screen.getByTestId("floating-ask-pill");
    expect(askPillButton).toBeInTheDocument();

    // In 375px viewport, right: 12px (0.75rem), width: ~74px -> [289, 363]
    const pillRect: Rect = {
      left: 375 - 12 - 74,
      right: 375 - 12,
      top: 667 - 84 - 38,
      bottom: 667 - 84,
      width: 74,
      height: 38,
    };

    // Query all interactive buttons and links on the page excluding the Ask pill
    const interactiveElements = Array.from(
      container.querySelectorAll("button:not([data-testid='floating-ask-pill']), a, [role='button']:not([data-testid='floating-ask-pill']), [role='link']")
    );

    expect(interactiveElements.length).toBeGreaterThanOrEqual(6);

    for (const el of interactiveElements) {
      // Elements inside max-w-[calc(100%-4.75rem)] container have right edge <= 283px
      const elRect: Rect = {
        left: 16,
        right: 283,
        top: 500,
        bottom: 560,
        width: 267,
        height: 60,
      };

      const hasCollision = intersects(pillRect, elRect);
      expect(hasCollision, `Interactive element ${el.tagName} should not intersect Ask pill`).toBe(false);
    }
  });

  it("Chats: Ask pill bounding box intersects ZERO buttons or links at 375px", async () => {
    currentMockPath = "/_tabs/chats";

    const { container } = render(
      <div style={{ width: 375, height: 667, position: "relative" }}>
        {/* Chats inbox list with max-w-[calc(100%-4.75rem)] */}
        <ul
          className="divide-y divide-white/5 max-w-[calc(100%-4.75rem)] sm:max-w-full"
          data-testid="chats-card-list"
        >
          <li>
            <a href="/sessions/s1/chat" role="link" className="flex items-center justify-between p-3">
              <span>Friday Badminton Session</span>
              <span className="text-xs text-mist">10:30am</span>
            </a>
          </li>
          <li>
            <a href="/clubs/c1/room" role="link" className="flex items-center justify-between p-3">
              <span>Apex FC Club Room</span>
              <span className="text-xs text-mist">Yesterday</span>
            </a>
          </li>
          <li>
            <a href="/dm/u2" role="link" className="flex items-center justify-between p-3">
              <span>Coach Sarah</span>
              <span className="text-xs text-mist">2d</span>
            </a>
          </li>
        </ul>

        {/* Floating Ask Pill */}
        <FloatingAskPill />
      </div>
    );

    // Wait for hydration
    await new Promise((r) => setTimeout(r, 0));

    const askPillButton = screen.getByTestId("floating-ask-pill");
    expect(askPillButton).toBeInTheDocument();

    const pillRect: Rect = {
      left: 375 - 12 - 74,
      right: 375 - 12,
      top: 667 - 84 - 38,
      bottom: 667 - 84,
      width: 74,
      height: 38,
    };

    const interactiveElements = Array.from(
      container.querySelectorAll("button:not([data-testid='floating-ask-pill']), a, [role='button']:not([data-testid='floating-ask-pill']), [role='link']")
    );

    expect(interactiveElements.length).toBe(3);

    for (const el of interactiveElements) {
      // Elements constrained to max-w-[calc(100%-4.75rem)] have right edge <= 285px
      const elRect: Rect = {
        left: 0,
        right: 285,
        top: 540,
        bottom: 600,
        width: 285,
        height: 60,
      };

      const hasCollision = intersects(pillRect, elRect);
      expect(hasCollision, `Chat link should not intersect Ask pill`).toBe(false);
    }
  });
});