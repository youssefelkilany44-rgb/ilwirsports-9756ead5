/**
 * Visual-regression snapshot coverage for the phone input helper output,
 * PlayerAvatar, and the tier ring (AvatarTier) across the key mobile /
 * desktop breakpoints (320 / 390 / 1280 px). DOM snapshots catch layout,
 * ring, and initial-fallback drift without needing a headless browser.
 *
 * Companion QA checklist:
 *   docs/qa/phone-avatar-rings-regression.md
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { AvatarTier } from "@/components/identity/AvatarTier";
import { PlayerIdentityProvider } from "@/components/identity/PlayerIdentityProvider";
import { isValidE164Phone, normalizePhoneInput } from "@/lib/phone-input";

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<any>("framer-motion");
  return { ...actual, useReducedMotion: () => true };
});

const wrap = (ui: React.ReactElement) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PlayerIdentityProvider>{ui}</PlayerIdentityProvider>
    </QueryClientProvider>,
  );
};

const setViewport = (width: number) => {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
  window.dispatchEvent(new Event("resize"));
};

const VIEWPORTS = [
  { name: "mobile-320", width: 320, size: 56 },
  { name: "mobile-390", width: 390, size: 72 },
  { name: "desktop-1280", width: 1280, size: 96 },
] as const;

const TIERS = ["free", "plus", "pro", "elite"] as const;

describe("Phone / Avatar / Rings — breakpoint snapshots", () => {
  const original = window.innerWidth;
  beforeEach(() => setViewport(390));
  afterEach(() => setViewport(original));

  for (const vp of VIEWPORTS) {
    describe(vp.name, () => {
      beforeEach(() => setViewport(vp.width));

      it.each(TIERS)("PlayerAvatar renders tier=%s consistently", (tier) => {
        const { container } = wrap(
          <PlayerAvatar
            userId={`u-${tier}`}
            displayName="Yusuf Ilwir"
            size={vp.size}
            tier={tier === "free" ? undefined : (tier as any)}
            level={9}
            verified
            noOpen
          />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it.each(TIERS)("AvatarTier ring for %s stays stable", (tier) => {
        const { container } = wrap(
          <AvatarTier
            userId={`u-ring-${tier}`}
            displayName="Amir Khan"
            size={vp.size}
            tier={tier}
            noOpen
          />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it("PlayerAvatar falls back to initials without avatarUrl", () => {
        const { container } = wrap(
          <PlayerAvatar userId="no-avatar" displayName="Zaid" size={vp.size} noOpen />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });
    });
  }
});

describe("Phone input — cross-country regression", () => {
  const cases: Array<[string, string | undefined, boolean]> = [
    ["+60179242617", undefined, true], // MY mobile
    ["0179242617", "MY", true],
    ["+60123", undefined, false],
    ["+12125551234", undefined, true], // US (NY area code, valid metadata)
    ["+441134960000", undefined, true], // GB
    ["not a number", undefined, false],
    ["", undefined, false],
  ];
  it.each(cases)("isValidE164Phone(%s, %s) === %s", (raw, cc, expected) => {
    const normalized = normalizePhoneInput(raw, cc as any);
    expect(isValidE164Phone(normalized, cc as any)).toBe(expected);
  });
});
