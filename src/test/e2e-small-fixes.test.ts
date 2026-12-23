// @vitest-environment happy-dom
/**
 * Regression tests for the 24 Dec signed-in E2E small fixes:
 *  - login redirect sanitizer never points back at /login (unwraps nesting)
 *  - session list caches all invalidate after edit/cancel
 *  - stale chunk 404 / vite:preloadError triggers the existing recovery reload
 *  - map back button targets /sessions
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const reportClientError = vi.fn(async () => {});
vi.mock("@/lib/error-reporter", () => ({
  reportClientError: (...a: unknown[]) => reportClientError(...(a as [])),
}));
vi.mock("sonner", () => ({ toast: vi.fn() }));

import { sanitizeLoginRedirect } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";
import { invalidateSessionListCaches } from "@/lib/session-cache";
import { installDynamicImportRecovery } from "@/lib/dynamic-import-recovery";

const reloadSpy = vi.fn();

beforeEach(() => {
  sessionStorage.clear();
  reloadSpy.mockClear();
  vi.useFakeTimers();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      pathname: "/sessions",
      href: "https://app.example.com/sessions",
      origin: "https://app.example.com",
      reload: reloadSpy,
    },
  });
  document.getElementById("ilwir-manual-refresh")?.remove();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sanitizeLoginRedirect", () => {
  it("keeps ordinary internal destinations", () => {
    expect(sanitizeLoginRedirect("/profile")).toBe("/profile");
    expect(sanitizeLoginRedirect("/sessions/abc?tab=chat")).toBe("/sessions/abc?tab=chat");
    expect(sanitizeLoginRedirect("/")).toBe("/");
  });

  it("never returns a /login destination", () => {
    expect(sanitizeLoginRedirect("/login")).toBeNull();
    expect(sanitizeLoginRedirect("/login/")).toBeNull();
    expect(sanitizeLoginRedirect("/login?tab=signup")).toBeNull();
  });

  it("unwraps double-encoded nested login redirects", () => {
    expect(sanitizeLoginRedirect("/login?redirect=%2Fprofile")).toBe("/profile");
    expect(
      sanitizeLoginRedirect("/login?redirect=%2Flogin%3Fredirect%3D%252Fprofile"),
    ).toBe("/profile");
  });

  it("rejects unsafe values (including unsafe inner redirects)", () => {
    expect(sanitizeLoginRedirect("https://evil.example")).toBeNull();
    expect(sanitizeLoginRedirect("//evil.example")).toBeNull();
    expect(sanitizeLoginRedirect("/login?redirect=https%3A%2F%2Fevil.example")).toBeNull();
    expect(sanitizeLoginRedirect(null)).toBeNull();
    expect(sanitizeLoginRedirect(undefined)).toBeNull();
  });

  it("resolveNextStep unwraps a nested login redirect instead of bouncing", () => {
    expect(
      resolveNextStep({
        redirect: "/login?redirect=%2Flogin%3Fredirect%3D%252Fprofile",
        onboardingComplete: true,
      }),
    ).toBe("/profile");
    expect(resolveNextStep({ redirect: "/login", onboardingComplete: true })).toBe("/");
  });
});

describe("session list cache invalidation", () => {
  it("invalidates every cache that renders session lists or maps", async () => {
    const invalidateQueries = vi.fn(async (_arg: { queryKey: string[] }) => undefined);
    await invalidateSessionListCaches({ invalidateQueries } as never);
    const roots = invalidateQueries.mock.calls.map((call) => call[0].queryKey[0]);
    expect(roots).toEqual(
      expect.arrayContaining([
        "sessions",
        "nearby-sessions",
        "my-sessions-grouped",
        "my-joined-session-ids",
        "nearby-sessions-map",
        "session-map-hosted",
        "host-dashboard",
      ]),
    );
  });

  it("the session manage sheet and session detail cancel use the shared helper", () => {
    const sheet = readFileSync(
      join(__dirname, "..", "components", "sessions", "ManageSessionSheet.tsx"),
      "utf8",
    );
    const detail = readFileSync(
      join(__dirname, "..", "routes", "sessions.$sessionId.tsx"),
      "utf8",
    );
    expect(sheet).toContain("invalidateSessionListCaches(qc)");
    expect(detail).toContain("invalidateSessionListCaches(qc)");
  });
});

describe("stale asset / preload recovery", () => {
  it("reloads once on vite:preloadError", () => {
    const uninstall = installDynamicImportRecovery();
    const event = new Event("vite:preloadError", { cancelable: true });
    Object.defineProperty(event, "payload", {
      value: new Error("Failed to fetch dynamically imported module: /assets/hand-old.js"),
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(500);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    uninstall();
  });

  it("reloads once when a same-origin JS asset 404s", () => {
    const uninstall = installDynamicImportRecovery();
    const script = document.createElement("script");
    script.src = "https://app.example.com/assets/hand-C_NPXTIp.js";
    document.body.appendChild(script);
    script.dispatchEvent(new Event("error"));
    script.remove();
    vi.advanceTimersByTime(500);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    uninstall();
  });

  it("ignores image and cross-origin resource errors", () => {
    const uninstall = installDynamicImportRecovery();
    const img = document.createElement("img");
    img.src = "https://app.example.com/wood-pattern.webp";
    document.body.appendChild(img);
    img.dispatchEvent(new Event("error"));
    img.remove();
    const thirdParty = document.createElement("script");
    thirdParty.src = "https://cdn.example.net/widget.js";
    document.body.appendChild(thirdParty);
    thirdParty.dispatchEvent(new Event("error"));
    thirdParty.remove();
    vi.advanceTimersByTime(500);
    expect(reloadSpy).not.toHaveBeenCalled();
    uninstall();
  });
});

describe("map back link and onboarding check handling", () => {
  it("map back button goes straight to /sessions instead of the referrer", () => {
    const src = readFileSync(join(__dirname, "..", "routes", "sessions.map.tsx"), "utf8");
    expect(src).not.toContain('useBackNavigation("/sessions")');
    expect(src).toContain('navigate({ to: "/sessions" })');
  });

  it("onboarding-check logs a string and treats timeouts as benign", () => {
    const src = readFileSync(join(__dirname, "..", "routes", "_tabs.tsx"), "utf8");
    expect(src).toContain("timed out after");
    expect(src).toContain("query failed — skipping redirect (");
    expect(src).not.toContain('console.warn("[onboarding-check] query failed — skipping redirect", {');
  });
});
