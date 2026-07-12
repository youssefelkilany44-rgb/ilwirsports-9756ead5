/**
 * Extended RouteErrorFallback tests:
 *  - reportClientError payloads never include raw token-like values
 *    (in `message` or `stack`), even when nested in URLs/headers.
 *  - On a mobile-sized viewport the fallback exposes the required ARIA
 *    landmarks/labels, has a single tabbable element receiving focus
 *    (no focus trap), and every interactive control has an accessible name.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

const reportClientError = vi.fn(async () => {});
const trackMock = vi.fn();

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: (...a: unknown[]) => reportClientError(...(a as [])),
}));
vi.mock("@/lib/analytics", () => ({ track: (...a: unknown[]) => trackMock(...a) }));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn(async () => {}) }),
  Link: ({ to, children, onClick, ...rest }: any) => (
    <a
      href={typeof to === "string" ? to : "#"}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

import { RouteErrorFallback } from "@/components/RouteErrorFallback";

beforeEach(() => {
  reportClientError.mockClear();
  trackMock.mockClear();
  // simulate small mobile viewport (jsdom doesn't auto-layout but window.* is read by some code)
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 812 });
});
afterEach(() => cleanup());

const SECRETS = [
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
  "Authorization: Bearer sk_live_ABCDEFGHIJKLMNOPQRSTUVWX",
  "https://api.example.com/v1?access_token=ya29.A0ARrdaM9LongOpaqueSecretValue123",
  "apikey=AIzaSyD-LongOpaqueGoogleApiKey1234",
];

describe("RouteErrorFallback — payload redaction", () => {
  it.each(SECRETS)("redacts token-like value %#", (raw) => {
    const err = new Error(`Loader failed for ${raw}`);
    err.stack = `Error: leak ${raw}\n    at loader (https://app/?token=${raw})`;
    render(
      <RouteErrorFallback
        source="route-sessions-detail"
        error={err}
        reset={() => {}}
        title="Couldn't load this session"
      />,
    );
    expect(reportClientError).toHaveBeenCalledTimes(1);
    const payload = (
      reportClientError.mock.calls[0] as unknown as [{ message: string; stack: string | null }]
    )[0];
    const blob = `${payload.message}\n${payload.stack ?? ""}`;
    expect(blob).not.toContain(raw);
    expect(blob).toContain("[redacted]");
    // raw error sentence prefix may stay, but the secret itself must be gone
    expect(payload.message).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
  });

  it("never surfaces raw error text in the rendered UI", () => {
    const raw = "INTERNAL: connection string postgres://user:s3cret@db/x failed";
    render(
      <RouteErrorFallback
        source="route-venues-detail"
        error={new Error(raw)}
        reset={() => {}}
        title="Venue not found or unavailable"
        description="Try browsing other venues."
      />,
    );
    expect(screen.queryByText(/INTERNAL:/)).toBeNull();
    expect(screen.queryByText(/s3cret/)).toBeNull();
    expect(screen.queryByText(/postgres:\/\//)).toBeNull();
  });
});

describe("RouteErrorFallback — mobile a11y", () => {
  it("exposes alert role, accessible heading focus, and named CTAs without a focus trap", () => {
    render(
      <RouteErrorFallback
        source="route-tournament-detail"
        error={new Error("x")}
        reset={() => {}}
        title="Tournament not found"
        description="It may have ended."
        primary={{ kind: "retry", label: "Retry" }}
        secondary={{ kind: "link", to: "/tournaments", label: "Browse tournaments" }}
      />,
    );

    // 1. Alert landmark + live region
    const alert = screen.getByRole("alert");
    expect(alert.getAttribute("aria-live")).toBe("assertive");
    expect(alert.getAttribute("aria-labelledby")).toBe("route-error-title");

    // 2. Heading is focused and labels the alert
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.id).toBe("route-error-title");
    expect(document.activeElement).toBe(heading);

    // 3. Every interactive control has an accessible name
    const retryBtn = screen.getByRole("button", { name: /retry/i });
    const browseLink = screen.getByRole("link", { name: /browse tournaments/i });
    expect(retryBtn.getAttribute("aria-label")).toBeTruthy();
    expect(browseLink.getAttribute("aria-label")).toBe("Browse tournaments");

    // 4. No focus trap — the only tabbable controls are heading + CTAs and
    //    none of them is `aria-hidden` or `tabindex > 0`.
    const tabbables = Array.from(
      document.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), [tabindex]"),
    );
    expect(tabbables.length).toBeGreaterThanOrEqual(3); // heading + 2 CTAs
    for (const el of tabbables) {
      expect(el.getAttribute("aria-hidden")).not.toBe("true");
      const ti = el.getAttribute("tabindex");
      if (ti != null) expect(Number(ti)).toBeLessThanOrEqual(0);
    }

    // 5. Decorative icon is aria-hidden
    expect(alert.querySelector('[aria-hidden="true"]')).toBeTruthy();
  });
});
