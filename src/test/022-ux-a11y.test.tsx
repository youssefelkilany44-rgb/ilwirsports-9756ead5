// @vitest-environment happy-dom
import React, { type AnchorHTMLAttributes } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import axe from "axe-core";

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    Link: ({ children, to, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) =>
      ReactModule.createElement("a", { href: to, ...props }, children),
  };
});

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) => {
      if (key === "home.hero.title") return "Prayer-aware sports sessions and community.";
      if (key === "home.discoveryMap") return "Open Discovery Map";
      if (key === "home.discover.aria")
        return "Discover trending sports, cities, sessions and clubs";
      if (key === "home.discover.label") return "Discover ILWIR";
      return key;
    },
  }),
}));

import { HomeIntro } from "@/components/home/HomeIntro";
import { HomeDiscoveryActions } from "@/components/root/HomeDiscoveryActions";

const T082_RULES = [
  "aria-required-children",
  "button-name",
  "heading-order",
  "label-content-name-mismatch",
  "link-name",
  "page-has-heading-one",
];

describe("Spec 022 T082 rendered accessibility checks", () => {
  it("keeps the home loading intro's heading and visible link names accessible", async () => {
    const { container } = render(<HomeIntro />);

    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Prayer-aware");
    expect(screen.getAllByRole("link").every((link) => link.textContent?.trim())).toBe(true);
    expect(
      [...container.querySelectorAll('nav[aria-label="Explore ILWIR"] a')].every((link) =>
        link.className.includes("min-h-[44px]"),
      ),
    ).toBe(true);
    expect(
      [...container.querySelectorAll('nav[aria-label="About ILWIR"] a')].every((link) =>
        link.className.includes("tap-44"),
      ),
    ).toBe(true);

    const result = await axe.run(container, {
      runOnly: { type: "rule", values: T082_RULES },
    });
    expect(result.violations).toEqual([]);
  });

  it("keeps visible home discovery link labels inside their accessible names", async () => {
    const { container } = render(<HomeDiscoveryActions />);

    expect(screen.getByRole("link", { name: "Open Discovery Map" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Discover ILWIR/ })).toBeInTheDocument();
    expect(container.querySelector('a[href="/discover"]')?.textContent?.trim()).toBe(
      "Discover ILWIR",
    );
    expect(
      [...container.querySelectorAll('a[href="/sessions/map"], a[href="/discover"]')].every(
        (link) => link.className.includes("min-h-[44px]"),
      ),
    ).toBe(true);

    const result = await axe.run(container, {
      runOnly: { type: "rule", values: ["label-content-name-mismatch"] },
    });
    expect(result.violations).toEqual([]);
  });
});
