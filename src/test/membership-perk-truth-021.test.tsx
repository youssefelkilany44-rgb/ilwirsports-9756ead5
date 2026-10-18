// 021 T049 / FR-031 / PIP 09-02 — one availability-aware perk renderer. Rendered output, queried by role and text:
// an unbuilt perk says "Coming soon" and offers no link; a built perk with a route offers "Open"; a built perk
// without a route renders nothing. The router Link is mocked as a plain anchor; the classifier is real.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import type { PerkKey } from "@/lib/membership-perks";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, className }: { children: React.ReactNode; to: string; className?: string }) =>
    React.createElement("a", { href: to, className }, children),
}));

import { PerkAvailability, PerkComingSoonBadge } from "@/components/membership/PerkAvailability";

afterEach(cleanup);

describe("021 T049 shared perk renderer", () => {
  it.each(["host.featured", "host.topOfHome", "voices.all", "vip"] as PerkKey[])(
    "unbuilt %s says Coming soon and offers no link, even when a route is passed",
    (perk) => {
      render(React.createElement(PerkAvailability, { perk, to: "/somewhere" }));
      expect(screen.getByText("Coming soon")).toBeTruthy();
      expect(screen.queryByRole("link")).toBeNull();
    },
  );

  it("a built perk with a route offers an Open link to that route", () => {
    render(React.createElement(PerkAvailability, { perk: "boost.7dMonthly" as PerkKey, to: "/profile" }));
    const link = screen.getByRole("link", { name: /open/i });
    expect(link.getAttribute("href")).toBe("/profile");
    expect(screen.queryByText("Coming soon")).toBeNull();
  });

  it("a built perk without a route renders nothing", () => {
    const { container } = render(React.createElement(PerkAvailability, { perk: "boost.7dMonthly" as PerkKey }));
    expect(container.textContent).toBe("");
  });

  it("the badge carries the stable test id the pages and audits look for", () => {
    render(React.createElement(PerkComingSoonBadge));
    expect(screen.getByTestId("perk-coming-soon").textContent).toBe("Coming soon");
  });
});
