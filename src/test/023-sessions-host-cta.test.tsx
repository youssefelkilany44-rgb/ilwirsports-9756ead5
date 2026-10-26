/**
 * 023 CREATE-BTN lane — the Sessions tab always offers a way to host.
 *
 * Owner bug: the "Host" FAB was hidden whenever the discovery list was empty,
 * so the radius-empty state ("No sessions within 50 km") had no host action.
 * Rules pinned here:
 *   1. The FAB is hidden ONLY while the filter sheet is open.
 *   2. Every non-error empty state carries a premium HostSessionCta to /sessions/new.
 *   3. A compact Host pill sits in the title row (the search row has no room at 375px).
 *   4. All motion is motion-safe gated; reduced motion keeps a steady static glow.
 *   5. The default (non-premium) FloatingActionButton is unchanged for clubs etc.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderInLocale } from "./support/locale-provider";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search: _s,
    params: _p,
    preload: _pl,
    preloadDelay: _pd,
    ...rest
  }: { children?: React.ReactNode; to?: string } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));

vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, Record<string, unknown> & { children?: React.ReactNode }>(
      (
        { children, whileHover, whileTap, animate, initial, exit, transition, variants, ...rest },
        ref,
      ) =>
        React.createElement(
          tag,
          { ref, ...rest } as React.HTMLAttributes<HTMLElement>,
          children as React.ReactNode,
        ),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => false,
  };
});

import { SessionsCreateFab } from "@/components/sessions/SessionsCreateFab";
import { HostSessionCta, HostSessionPill } from "@/components/sessions/HostSessionCta";
import { FloatingActionButton } from "@/components/layout/FloatingActionButton";

const ROOT = join(__dirname, "..", "..");
const ROUTE = readFileSync(join(ROOT, "src/routes/_tabs.sessions.tsx"), "utf8");
const CSS = readFileSync(join(ROOT, "src/styles.css"), "utf8");

/** A class is un-gated motion when it animates or transforms without `motion-safe:`. */
function isUngatedMotion(token: string): boolean {
  const motionful = /(^|:)animate-/.test(token) || /(^|:)(scale|rotate)-/.test(token);
  return motionful && !token.startsWith("motion-safe:");
}

function classTokens(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>("*"))
    .flatMap((el) => (el.getAttribute("class") ?? "").split(/\s+/))
    .filter(Boolean);
}

afterEach(() => cleanup());

describe("023 · FAB visibility: never hidden by an empty list", () => {
  it("the route hides the FAB only for the filter sheet", () => {
    expect(ROUTE).toContain("<SessionsCreateFab hidden={filterSheetOpen} />");
    expect(ROUTE).not.toMatch(/<SessionsCreateFab[^>]*displayList/);
  });

  it("the create link is present when there are no sessions (default props)", () => {
    renderInLocale(<SessionsCreateFab />, "en");
    const link = screen.getByRole("link", { name: "Host a session" });
    expect(link.getAttribute("href")).toBe("/sessions/new");
  });

  it("the create link is removed only when hidden (filter sheet open)", () => {
    renderInLocale(<SessionsCreateFab hidden />, "en");
    expect(screen.queryByRole("link", { name: "Host a session" })).toBeNull();
  });

  it("NEGATIVE CONTROL: the shared FAB stays unchanged by default (clubs)", () => {
    const { container } = renderInLocale(
      <FloatingActionButton to="/clubs/new" icon={<span>+</span>} label="Create club" />,
      "en",
    );
    const link = screen.getByRole("link", { name: "Create club" });
    expect(link.hasAttribute("data-premium-fab")).toBe(false);
    expect(classTokens(container).filter((t) => /animate-/.test(t))).toEqual([]);
  });
});

describe("023 · empty-state host CTA", () => {
  it("HostSessionCta links to /sessions/new under its accessible label", () => {
    renderInLocale(
      <HostSessionCta
        label="Host a session"
        headline="Be the first to host near you"
        testId="host-session-cta"
      />,
      "en",
    );
    const link = screen.getByRole("link", { name: "Host a session" });
    expect(link.getAttribute("href")).toBe("/sessions/new");
    expect(link.getAttribute("data-testid")).toBe("host-session-cta");
    expect(screen.getByText("Be the first to host near you")).toBeTruthy();
  });

  it("radius-empty leads with the host CTA and keeps widen + show-all as they were", () => {
    const start = ROUTE.indexOf('data-testid="sessions-empty-radius"');
    const showAll = ROUTE.indexOf('t("sessions.empty.radius.showAll")', start);
    expect(start).toBeGreaterThan(-1);
    expect(showAll).toBeGreaterThan(start);
    const block = ROUTE.slice(start, showAll);
    expect(block).toContain("<HostSessionCta");
    expect(block.indexOf("<HostSessionCta")).toBeLessThan(
      block.indexOf('t("sessions.empty.radius.widen"'),
    );
    expect(ROUTE).toContain('t("sessions.empty.radius.widen", { km: nextRadius(radiusKm) })');
    expect(ROUTE).toContain('t("sessions.empty.radius.showAll")');
  });

  it("every non-error empty branch carries the CTA", () => {
    const count = (ROUTE.match(/<HostSessionCta/g) ?? []).length;
    expect(count).toBeGreaterThanOrEqual(4);
  });

  it("the error branch does not ask people to host while discovery is failing", () => {
    const errStart = ROUTE.indexOf('data-testid="sessions-empty-fallback"');
    const errEnd = ROUTE.indexOf('data-testid="sessions-empty-filtered"', errStart);
    expect(errStart).toBeGreaterThan(-1);
    expect(errEnd).toBeGreaterThan(errStart);
    expect(ROUTE.slice(errStart, errEnd)).not.toContain("HostSessionCta");
  });
});

describe("023 · header Host pill", () => {
  it("sits in the title row, between the heading and the tagline", () => {
    const title = ROUTE.indexOf('t("sessions.title")');
    const pill = ROUTE.indexOf("<HostSessionPill");
    const tagline = ROUTE.indexOf('t("sessions.tagline")');
    expect(pill).toBeGreaterThan(title);
    expect(pill).toBeLessThan(tagline);
  });

  it("links to /sessions/new with the visible 'Host' label inside its accessible name", () => {
    renderInLocale(<HostSessionPill />, "en");
    const link = screen.getByRole("link", { name: "Host a session" });
    expect(link.getAttribute("href")).toBe("/sessions/new");
    expect(link.textContent).toContain("Host");
  });
});

describe("023 · premium motion is gated and reduced-motion safe", () => {
  it("every animated or transforming class is motion-safe prefixed", () => {
    const { container } = renderInLocale(
      <>
        <SessionsCreateFab />
        <HostSessionCta label="Host a session" headline="Be the first to host near you" />
        <HostSessionPill />
      </>,
      "en",
    );
    const tokens = classTokens(container);
    expect(tokens.filter(isUngatedMotion)).toEqual([]);
  });

  it("carries the breathing glow, the sweep, the press and the plus rotation", () => {
    const { container } = renderInLocale(<SessionsCreateFab />, "en");
    const tokens = classTokens(container);
    expect(tokens.some((t) => t.startsWith("motion-safe:animate-[ilwir-aura-breathe_3.2s"))).toBe(
      true,
    );
    expect(tokens.some((t) => t.startsWith("motion-safe:animate-[ilwir-host-sweep_9s"))).toBe(true);
    expect(tokens).toContain("motion-safe:active:scale-[0.96]");
    expect(tokens).toContain("motion-safe:group-hover:rotate-90");
    expect(tokens).toContain("motion-safe:group-focus-visible:rotate-90");
  });

  it("reduced motion: the sweep is removed and the glow ring keeps a steady opacity", () => {
    const { container } = renderInLocale(
      <HostSessionCta label="Host a session" headline="Be the first to host near you" />,
      "en",
    );
    const sweep = container.querySelector("[data-premium-sweep]");
    const glow = container.querySelector("[data-premium-glow]");
    expect(sweep).not.toBeNull();
    expect(glow).not.toBeNull();
    expect(sweep!.getAttribute("class")).toContain("motion-reduce:hidden");
    expect(glow!.getAttribute("class")).toMatch(/(^|\s)opacity-\d+(\s|$)/);
  });

  it("reduced motion: the button keeps a static emerald glow shadow", () => {
    renderInLocale(<HostSessionCta label="Host a session" />, "en");
    const link = screen.getByRole("link", { name: "Host a session" });
    expect(link.getAttribute("class")).toContain("shadow-[");
    expect(link.getAttribute("class")).toContain("emerald");
  });

  it("the press uses an overshoot curve, and the ink is fixed for contrast", () => {
    renderInLocale(<HostSessionCta label="Host a session" />, "en");
    const link = screen.getByRole("link", { name: "Host a session" });
    const cls = link.getAttribute("class") ?? "";
    expect(cls).toContain("ease-[cubic-bezier(0.34,1.56,0.64,1)]");
    expect(cls).toContain("text-[oklch(0.13_0_0)]");
    expect(cls).not.toContain("text-primary-foreground");
  });

  it("press-in is fast (150ms) and the spring is reserved for the release", () => {
    renderInLocale(<HostSessionCta label="Host a session" />, "en");
    const cls = screen.getByRole("link", { name: "Host a session" }).getAttribute("class") ?? "";
    expect(cls).toContain("motion-safe:active:duration-150");
    expect(cls).toContain("motion-safe:active:ease-out");
    expect(cls).toContain("duration-500");
  });

  it("the premium surfaces never use transition-all", () => {
    const { container } = renderInLocale(
      <>
        <SessionsCreateFab />
        <HostSessionCta label="Host a session" />
        <HostSessionPill />
      </>,
      "en",
    );
    expect(classTokens(container)).not.toContain("transition-all");
  });

  it("the sweep keyframe travels once per cycle and idles off-screen", () => {
    const start = CSS.indexOf("@keyframes ilwir-host-sweep");
    expect(start).toBeGreaterThan(-1);
    const body = CSS.slice(start, CSS.indexOf("@keyframes", start + 10));
    expect(body).toMatch(/12%\s*\{\s*transform:\s*translateX\(220%\)/);
    expect(body).toMatch(/100%\s*\{\s*transform:\s*translateX\(220%\)/);
  });

  it("NEGATIVE CONTROL: the gate catches an ungated animate, a hover-only animate and an ungated scale", () => {
    const bad = [
      "animate-[ilwir-host-sweep_9s_ease-out_infinite]",
      "hover:animate-[ilwir-aura-breathe_3.2s_ease-in-out_infinite]",
      "group-hover:rotate-90",
    ];
    const good = [
      "motion-safe:animate-[ilwir-host-sweep_9s_ease-out_infinite]",
      "motion-safe:group-hover:rotate-90",
      "motion-reduce:hidden",
    ];
    expect(bad.filter(isUngatedMotion)).toEqual(bad);
    expect(good.filter(isUngatedMotion)).toEqual([]);
  });
});
