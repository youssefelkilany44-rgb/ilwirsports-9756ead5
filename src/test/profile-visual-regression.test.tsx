/**
 * Visual regression (DOM snapshot) for profile hero surfaces across
 * 320px, 390px, and desktop (1280px). Snapshots the rendered markup so
 * future layout drift on the tier-ring avatar, stat tiles, and
 * breakdown CTA is caught in CI.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { PlayerIdentityProvider } from "@/components/identity/PlayerIdentityProvider";
import { CountUpStatTile } from "@/components/profile/CountUpStatTile";
import { ViewBreakdownCTA } from "@/components/profile/ViewBreakdownCTA";

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<any>("framer-motion");
  return { ...actual, useReducedMotion: () => true };
});

const VIEWPORTS = [
  { name: "mobile-320", width: 320 },
  { name: "mobile-390", width: 390 },
  { name: "desktop-1280", width: 1280 },
] as const;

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

describe("Profile visual regression — DOM snapshots per viewport", () => {
  const original = window.innerWidth;
  beforeEach(() => setViewport(390));
  afterEach(() => setViewport(original));

  for (const vp of VIEWPORTS) {
    describe(vp.name, () => {
      beforeEach(() => setViewport(vp.width));

      it("tier-ring avatar (elite, lv 12, verified)", () => {
        const { container } = wrap(
          <PlayerAvatar
            userId="u1"
            displayName="Yusuf Ilwir"
            size={vp.width < 400 ? 72 : 96}
            tier="elite"
            level={12}
            verified
            noOpen
          />,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it("stat tiles row (consistency / streak / wins)", () => {
        const { container } = wrap(
          <div className="grid grid-cols-3 gap-2">
            <CountUpStatTile label="Consistency" value={87} suffix="%" accent="emerald" />
            <CountUpStatTile label="Streak" value={21} suffix="d" accent="gold" />
            <CountUpStatTile label="Wins" value={142} accent="sapphire" />
          </div>,
        );
        expect(container.firstElementChild).toMatchSnapshot();
      });

      it("view breakdown CTA", () => {
        const { container } = wrap(<ViewBreakdownCTA onClick={() => {}} />);
        expect(container.firstElementChild).toMatchSnapshot();
      });
    });
  }
});
