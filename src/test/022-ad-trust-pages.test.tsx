import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ children, to, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) =>
    React.createElement("a", { ...props, href: to }, children),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/ui/ilwir/DiamondIcon", () => ({ DiamondIcon: () => null }));

import { Route as CookiesRoute } from "@/routes/cookies";
import { Route as DisclaimerRoute } from "@/routes/disclaimer";
import { Route as EditorialPolicyRoute } from "@/routes/editorial-policy";
import { Route as FaqRoute } from "@/routes/faq";

afterEach(cleanup);

function renderRoute(route: { options: { component?: React.ComponentType } }) {
  const Component = route.options.component;
  if (!Component) throw new Error("Route component is missing");
  return render(<Component />);
}

describe("Spec 022 AD T101 public trust pages", () => {
  it.each([
    ["/cookies", CookiesRoute],
    ["/disclaimer", DisclaimerRoute],
    ["/editorial-policy", EditorialPolicyRoute],
    ["/faq", FaqRoute],
  ])("publishes %s with a canonical URL and no noindex directive", (path, route) => {
    const head = (route.options as { head?: (args: unknown) => unknown }).head?.({});
    expect(head).toBeTruthy();
    expect(JSON.stringify(head)).toContain(`https://ilwirsports.app${path}`);
    expect(JSON.stringify(head)).not.toMatch(/noindex/i);
  });

  it("restates only the cookie claims already present in the privacy policy", () => {
    renderRoute(CookiesRoute);
    expect(screen.getByRole("heading", { level: 1, name: "Cookie Policy" })).toBeTruthy();
    expect(screen.getByText(/essential cookies for authentication and limited analytics/i)).toBeTruthy();
    expect(screen.getByText(/control non-essential tracking from your device settings/i)).toBeTruthy();
  });

  it("restates the existing service disclaimer and refund terms", () => {
    renderRoute(DisclaimerRoute);
    expect(screen.getByRole("heading", { level: 1, name: "Disclaimer" })).toBeTruthy();
    expect(screen.getByText(/provided “as is”/i)).toBeTruthy();
    expect(screen.getByText(/ILWIR facilitates payment processing/i)).toBeTruthy();
    expect(screen.getByText(/refunds are governed by the host's stated policy/i)).toBeTruthy();
  });

  it("keeps editorial responsibility grounded in the existing user-content terms", () => {
    renderRoute(EditorialPolicyRoute);
    expect(screen.getByRole("heading", { level: 1, name: "Editorial Policy" })).toBeTruthy();
    expect(screen.getByText(/you retain ownership of content you post/i)).toBeTruthy();
    expect(screen.getByText(/you are responsible for the content you upload/i)).toBeTruthy();
    expect(screen.getByText(/\[OWNER REVIEW\]/)).toBeTruthy();
  });

  it("serves a public FAQ instead of redirecting guests into settings", () => {
    expect(FaqRoute.options).not.toHaveProperty("beforeLoad");
    renderRoute(FaqRoute);
    expect(screen.getByRole("heading", { level: 1, name: "Frequently Asked Questions" })).toBeTruthy();
    expect(screen.getByText(/owned, operated, and managed by KILANY \(M\) SDN BHD/i)).toBeTruthy();
    expect(screen.getByText("Hosts set their own session fees.")).toBeTruthy();
    expect(
      screen.getByText(/refunds are governed by the host’s stated policy and applicable consumer law/i),
    ).toBeTruthy();
    expect(screen.getByText(/you retain ownership of content you post/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /privacy policy/i }).getAttribute("href")).toBe("/privacy");
  });

  it("links all new public trust routes from the site footer and pages sitemap", () => {
    const footer = readFileSync("src/routes/__root.tsx", "utf8");
    const sitemap = readFileSync("src/lib/sitemap-shared.ts", "utf8");
    for (const path of ["/cookies", "/disclaimer", "/editorial-policy", "/faq"]) {
      expect(footer).toContain(`href: "${path}"`);
      expect(sitemap).toContain(`path: "${path}"`);
    }
  });
});
