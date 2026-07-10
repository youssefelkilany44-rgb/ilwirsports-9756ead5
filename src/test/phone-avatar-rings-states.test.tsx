/**
 * State matrix snapshots for the phone / avatar / rings surfaces across
 * 320 / 390 / 768 / 1280 px. Complements
 * `phone-avatar-rings-breakpoints.test.tsx` by locking the empty, loading,
 * error, and valid states — the states most likely to drift when the
 * PlayerAvatar / AvatarTier / phone-input pipeline is refactored.
 *
 * Companion QA: docs/qa/phone-avatar-rings-regression.md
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
  { name: "vp-320", width: 320, size: 40 },
  { name: "vp-390", width: 390, size: 56 },
  { name: "vp-768", width: 768, size: 72 },
  { name: "vp-1280", width: 1280, size: 96 },
] as const;

describe("Avatar / Rings — state matrix across breakpoints", () => {
  const original = window.innerWidth;
  beforeEach(() => setViewport(390));
  afterEach(() => setViewport(original));

  for (const vp of VIEWPORTS) {
    describe(vp.name, () => {
      beforeEach(() => setViewport(vp.width));

      it("empty state — no userId, no avatar, no name", () => {
        const { container } = wrap(
          <PlayerAvatar userId={null} displayName={null} size={vp.size} noOpen />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it("loading state — placeholder while identity resolves", () => {
        const { container } = wrap(
          <PlayerAvatar userId="loading-user" displayName={undefined} size={vp.size} noOpen />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it("error state — broken avatarUrl falls back to initials", () => {
        const { container } = wrap(
          <PlayerAvatar
            userId="broken-user"
            displayName="Broken Avatar"
            avatarUrl="https://invalid.local/does-not-exist.png"
            size={vp.size}
            noOpen
          />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it("valid state — full identity + tier ring (pro)", () => {
        const { container } = wrap(
          <AvatarTier
            userId="valid-user"
            displayName="Yusuf Ilwir"
            tier="pro"
            size={vp.size}
            noOpen
          />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });
    });
  }
});

describe("Phone input — state matrix", () => {
  const cases: Array<{ label: string; raw: string; cc?: string; valid: boolean }> = [
    { label: "empty", raw: "", valid: false },
    { label: "loading/partial", raw: "+60", valid: false },
    { label: "error/garbage", raw: "not a number", valid: false },
    { label: "error/short", raw: "+60123", valid: false },
    { label: "valid/MY", raw: "+60179242617", valid: true },
    { label: "valid/US", raw: "+12125551234", valid: true },
    { label: "valid/GB", raw: "+441134960000", valid: true },
    { label: "valid/national+cc", raw: "0179242617", cc: "MY", valid: true },
  ];

  it.each(cases)("$label → valid=$valid", ({ raw, cc, valid }) => {
    const normalized = normalizePhoneInput(raw, cc as any);
    expect(isValidE164Phone(normalized, cc as any)).toBe(valid);
    expect({ raw, cc: cc ?? null, normalized, valid }).toMatchSnapshot();
  });
});
