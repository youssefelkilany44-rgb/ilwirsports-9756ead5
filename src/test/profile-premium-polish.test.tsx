/**
 * Lightweight DOM assertions for the profile polish pass:
 *   - PlayerAvatar level chip + verified tick appear at right sizes
 *   - ViewBreakdownCTA renders label/hint, wires onClick, breathing glow present
 *   - CountUpStatTile renders final value under reduced motion immediately
 *
 * Framer's useReducedMotion is mocked to `true` so tests don't have to wait
 * on requestAnimationFrame.
 */
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import { PlayerIdentityProvider } from "@/components/identity/PlayerIdentityProvider";
import { ViewBreakdownCTA } from "@/components/profile/ViewBreakdownCTA";
import { CountUpStatTile } from "@/components/profile/CountUpStatTile";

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

describe("PlayerAvatar — level + verified overlays", () => {
  it("renders LV chip when size >= 56 and level >= 1", () => {
    const { getByLabelText } = wrap(
      <PlayerAvatar userId="u" displayName="Y" size={64} level={12} tier="elite" noOpen />,
    );
    expect(getByLabelText("Level 12")).toBeTruthy();
  });

  it("hides LV chip when level is not provided", () => {
    const { container } = wrap(
      <PlayerAvatar userId="u2" displayName="Z" size={64} noOpen />,
    );
    expect(container.querySelector('[aria-label^="Level "]')).toBeNull();
  });



  it("renders verified tick when verified and size >= 40", () => {
    const { getByLabelText } = wrap(
      <PlayerAvatar userId="u" displayName="Y" size={64} verified noOpen />,
    );
    expect(getByLabelText("Verified")).toBeTruthy();
  });
});

describe("ViewBreakdownCTA — premium styling + interaction", () => {
  it("renders label + hint and triggers onClick", () => {
    const onClick = vi.fn();
    const { getByRole, container } = render(
      <ViewBreakdownCTA label="View breakdown" hint="See your reputation" onClick={onClick} />,
    );
    const btn = getByRole("button", { name: /view breakdown/i });
    expect(container.innerHTML).toContain("See your reputation");
    // premium ring + emerald glow classes
    expect(container.innerHTML).toContain("border-emerald-glow/25");
    expect(container.innerHTML).toContain("blur-2xl");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("CountUpStatTile — reduced motion", () => {
  it("shows the final value immediately when reduced motion is on", () => {
    const { getByText } = render(<CountUpStatTile label="MVPs" value={42} accent="gold" />);
    expect(getByText("42")).toBeTruthy();
  });
});
