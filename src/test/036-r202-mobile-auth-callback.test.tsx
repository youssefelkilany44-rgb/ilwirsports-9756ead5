/** R202: WhatsApp/mobile callbacks never spin forever or lose a safe join link. */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  navigate: vi.fn(),
  setSession: vi.fn(),
  exchange: vi.fn(),
  profile: vi.fn(),
  wait: vi.fn(),
  report: vi.fn(),
  track: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => ({ options: opts }),
  useNavigate: () => h.navigate,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      setSession: h.setSession, exchangeCodeForSession: h.exchange,
    },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: h.profile }),
      }),
    }),
  },
}));
vi.mock("@/lib/oauth-callback-session", () => ({
  waitForOAuthSession: h.wait,
}));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: h.report }));
vi.mock("@/lib/analytics", () => ({ track: h.track }));
vi.mock("@/components/ui/loading", () => ({
  FullPageLoader: ({ label }: { label: string }) => <span>{label}</span>,
}));

import { Route, AUTH_CALLBACK_EXCHANGE_MS, AUTH_CALLBACK_PROFILE_MS,
  AUTH_CALLBACK_SLOW_NOTICE_MS, AUTH_CALLBACK_ROUTER_FALLBACK_MS,
  forceOAuthCallbackRedirect } from "@/routes/auth.callback";

const Page = (Route.options as any).component;
const NEVER: Promise<never> = new Promise(() => {});
const SESSION = { user: { id: "test-account" } };

function mount(path: string) {
  window.history.replaceState(null, "", path);
  return render(<Page />);
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  h.navigate.mockReset();
  h.setSession.mockReset().mockResolvedValue({ error: null });
  h.exchange.mockReset().mockResolvedValue({ error: null });
  h.profile.mockReset().mockResolvedValue({ data: { onboarded: true }, error: null });
  h.wait.mockReset().mockResolvedValue(SESSION);
  h.report.mockReset();
  h.track.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("R202 bounded mobile OAuth callback", () => {
  it("uses a verified SDK session immediately without a second browser-storage lookup", async () => {
    h.setSession.mockResolvedValue({
      error: null, data: { session: SESSION },
    });
    mount("/auth/callback?next=%2Fjoin%2Frsx-9pm-to-11-pm-amvh#access_token=a.b.c&refresh_token=r");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(h.wait).not.toHaveBeenCalled();
    expect(h.navigate).toHaveBeenCalledWith({
      href: "/join/rsx-9pm-to-11-pm-amvh", replace: true,
    });
    expect(h.track).toHaveBeenCalledWith("auth.callback.result",
      expect.objectContaining({ outcome: "success", stage: "complete" }));
  });

  it("recovers from a never-resolving broker setSession within five seconds, keeping WhatsApp join intent", async () => {
    h.setSession.mockReturnValue(NEVER);
    mount("/auth/callback?next=%2Fjoin%2Frsx-9pm-to-11-pm-ampy#access_token=a.b.c&refresh_token=r");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTH_CALLBACK_EXCHANGE_MS + 20);
    });
    expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({
      to: "/login", replace: true,
      search: expect.objectContaining({
        oauth_error: "timeout", redirect: "/join/rsx-9pm-to-11-pm-ampy",
      }),
    }));
    expect(h.track).toHaveBeenCalledWith("auth.callback.result", expect.objectContaining({
      outcome: "timeout", stage: "broker",
    }));
    expect(JSON.stringify(h.track.mock.calls)).not.toContain("access_token");
  });

  it("recovers when a PKCE exchange never settles, without skipping auth", async () => {
    h.exchange.mockReturnValue(NEVER);
    mount("/auth/callback?code=SECRET&next=%2Fjoin%2Fgame");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTH_CALLBACK_EXCHANGE_MS + 20);
    });
    expect(h.navigate).toHaveBeenCalledWith(expect.objectContaining({
      to: "/login",
      search: expect.objectContaining({
        oauth_error: "timeout", redirect: "/join/game",
      }),
    }));
    expect(h.wait).not.toHaveBeenCalled();
    expect(JSON.stringify(h.report.mock.calls)).not.toContain("SECRET");
  });

  it("does not hang forever on the profile lookup after a real session exists", async () => {
    h.profile.mockReturnValue(NEVER);
    mount("/auth/callback?next=%2Fjoin%2Fgame");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTH_CALLBACK_PROFILE_MS + 20);
    });
    expect(h.navigate).toHaveBeenCalledWith({
      href: "/join/game", replace: true,
    });
    expect(h.track).toHaveBeenCalledWith("auth.callback.result", expect.objectContaining({
      outcome: "success", stage: "complete",
    }));
  });

  it("shows a real recovery link rather than a forever spinner on weak mobile networks", async () => {
    h.wait.mockReturnValue(NEVER);
    mount("/auth/callback?next=%2Fjoin%2Fgame");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTH_CALLBACK_SLOW_NOTICE_MS + 10);
    });
    const link = screen.getByTestId("auth-callback-retry") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toContain("redirect=%2Fjoin%2Fgame");
    expect(screen.getByText(/taking longer than expected/i)).toBeTruthy();
    expect(link.getAttribute("href")).not.toContain("/auth/callback");
  });

  it("respects the redirect allowlist and cannot follow an external URL", async () => {
    mount("/auth/callback?next=%2F%2Fevil.example");
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(h.navigate).toHaveBeenCalledWith({ href: "/", replace: true });
  });
});


describe("R203 callback navigation fallback stays armed after router starts navigation", () => {
  it("hard-redirects to login when the callback URL is still present, even if soft navigate was already called", () => {
    const replace = vi.fn();
    const href = "/login?oauth_error=no_session&redirect=%2Fjoin%2Frsx-9pm-to-11-pm-amvh";
    expect(forceOAuthCallbackRedirect("/auth/callback", href, replace)).toBe(true);
    expect(replace).toHaveBeenCalledExactlyOnceWith(href);
    expect(AUTH_CALLBACK_ROUTER_FALLBACK_MS).toBeLessThanOrEqual(1_500);
  });

  it("does not double-navigate after route completion", () => {
    const replace = vi.fn();
    expect(forceOAuthCallbackRedirect("/login", "/login", replace)).toBe(false);
    expect(forceOAuthCallbackRedirect("/join/rsx", "/login", replace)).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });

  it("refuses external and callback-loop destinations even when the original URL is stalled", () => {
    const replace = vi.fn();
    for (const target of ["//evil.example", "https://evil.example", "/auth/callback?next=%2Fjoin",
      "/\\evil.example", null]) {
      expect(forceOAuthCallbackRedirect("/auth/callback", target, replace)).toBe(false);
    }
    expect(replace).not.toHaveBeenCalled();
  });
});
