import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Stub @tanstack/react-router Link to a plain <a> so the tile is testable
// without booting a full router.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
}));

import { GlobalProofTiles } from "@/components/home/GlobalProofTiles";

describe("<GlobalProofTiles />", () => {
  it("renders a skeleton + aria-busy + loading aria-label when value is undefined", () => {
    render(<GlobalProofTiles sessions={undefined} clubs={undefined} mvps={undefined} />);
    const sessionsTile = screen.getByTestId("stat-tile-sessions");
    expect(sessionsTile).toHaveAttribute("aria-busy", "true");
    expect(sessionsTile).toHaveAttribute(
      "aria-label",
      "Sessions — loading hosted worldwide",
    );
    expect(sessionsTile.getAttribute("data-state")).toBe("loading");
    expect(screen.getByTestId("stat-skeleton-sessions")).toBeInTheDocument();
    expect(screen.queryByTestId("stat-value-sessions")).not.toBeInTheDocument();
  });

  it('renders "—" fallback at reduced opacity when value is null', () => {
    render(<GlobalProofTiles sessions={null} clubs={null} mvps={null} />);
    const value = screen.getByTestId("stat-value-clubs");
    expect(value.textContent).toBe("—");
    expect(value.className).toContain("opacity-50");
    expect(value.getAttribute("style") ?? "").not.toContain("text-shadow");

    const tile = screen.getByTestId("stat-tile-clubs");
    expect(tile).not.toHaveAttribute("aria-busy");
    expect(tile.getAttribute("data-state")).toBe("fallback");
    expect(tile).toHaveAttribute(
      "aria-label",
      "— Clubs — active brotherhoods",
    );
  });

  it("renders exact aria-label and value when stats resolve", () => {
    render(<GlobalProofTiles sessions={1234} clubs={56} mvps={789} />);
    const sessions = screen.getByTestId("stat-tile-sessions");
    expect(sessions).toHaveAttribute(
      "aria-label",
      "1234 Sessions — hosted worldwide",
    );
    expect(sessions).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("stat-value-mvps").textContent).toBe("789");
    expect(screen.getByTestId("stat-tile-mvps")).toHaveAttribute(
      "aria-label",
      "789 MVPs — players honoured",
    );
  });

  it("includes focus-visible ring + min-h-11 tap target classes on every tile", () => {
    render(<GlobalProofTiles sessions={1} clubs={2} mvps={3} />);
    for (const label of ["sessions", "clubs", "mvps"]) {
      const tile = screen.getByTestId(`stat-tile-${label}`);
      expect(tile.className).toContain("focus-visible:ring-2");
      expect(tile.className).toContain("focus-visible:ring-offset-2");
      expect(tile.className).toContain("min-h-11");
      expect(tile.className).toContain("touch-manipulation");
    }
  });

  it("links each tile to its canonical route", () => {
    render(<GlobalProofTiles sessions={1} clubs={2} mvps={3} />);
    expect(screen.getByTestId("stat-tile-sessions")).toHaveAttribute("href", "/sessions");
    expect(screen.getByTestId("stat-tile-clubs")).toHaveAttribute("href", "/clubs");
    expect(screen.getByTestId("stat-tile-mvps")).toHaveAttribute("href", "/leaderboards");
  });
});
