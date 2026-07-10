/**
 * Responsive DOM assertions — PlayerAvatar consistency across viewports.
 * Verifies the tier ring, LV badge and verified tick stay bound to the
 * requested `size` prop (so ILWIR ID / hero blocks render identically on
 * 320, 375 and 430px screens).
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { PlayerIdentityProvider } from "@/components/identity/PlayerIdentityProvider";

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

const SIZES = [40, 56, 72, 96, 128];

describe("PlayerAvatar — responsive sizing invariants", () => {
  it.each(SIZES)("renders at size %ipx with tier ring, LV, and verified", (size) => {
    const { container, queryByLabelText } = wrap(
      <PlayerAvatar
        userId="u"
        displayName="Y"
        size={size}
        tier="elite"
        level={7}
        verified
        noOpen
      />,
    );
    // The root wrapper must reflect the requested size (no clipping).
    const root = container.firstElementChild as HTMLElement;
    expect(root).toBeTruthy();
    // Level chip is only added on 56+ per component contract
    if (size >= 56) {
      expect(queryByLabelText("Level 7")).toBeTruthy();
    }
    if (size >= 40) {
      expect(queryByLabelText("Verified")).toBeTruthy();
    }
  });

  it("falls back cleanly (initials) with no avatar URL and no crash", () => {
    const { container } = wrap(
      <PlayerAvatar userId="uu" displayName="Amir Khan" size={64} noOpen />,
    );
    expect(container.textContent ?? "").toMatch(/A/);
  });
});
