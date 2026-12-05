// @vitest-environment happy-dom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  search: {} as Record<string, unknown>,
  navigate: vi.fn(),
  signInWithOAuth: vi.fn(),
  waitForOAuthSession: vi.fn(),
  getSession: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  setSession: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useSearch: () => harness.search,
  }),
  useNavigate: () => harness.navigate,
  redirect: (options: unknown) => options,
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      getSession: harness.getSession,
      signOut: vi.fn(async () => ({ error: null })),
      resend: vi.fn(),
      exchangeCodeForSession: harness.exchangeCodeForSession,
      setSession: harness.setSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { onboarded: true } }) }) }),
    }),
  },
}));
vi.mock("@/integrations/lovable/index", () => ({
  lovable: { auth: { signInWithOAuth: harness.signInWithOAuth } },
}));
vi.mock("@/lib/current-user", () => ({
  currentUserId: async () => null,
  currentSession: async () => null,
}));
vi.mock("@/lib/legal-acceptance", () => ({ recordLegalAcceptance: vi.fn() }));
vi.mock("@/lib/next-step", () => ({
  resolveNextStep: ({ redirect }: { redirect: string | null }) => redirect ?? "/onboarding",
}));
vi.mock("@/lib/oauth-callback-session", () => ({
  waitForOAuthSession: harness.waitForOAuthSession,
}));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn() }));
vi.mock("@/components/ui/loading", () => ({ FullPageLoader: () => null }));
vi.mock("@/lib/native-bridge", () => ({ safeIsCapacitor: () => false }));
vi.mock("@/lib/external-open", () => ({ detectInAppWebView: () => null, openExternal: vi.fn() }));
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, vars?: Record<string, string | number>) =>
      key === "lgn.google"
        ? "Continue with Google"
        : key === "lgn.apple"
          ? "Continue with Apple"
          : key === "lgn.oauthFail"
            ? `${vars?.provider} sign-in didn't complete`
            : key,
  }),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/auth/turnstile-widget", () => ({ TurnstileWidget: () => null }));
vi.mock("@/components/auth/PasswordStrength", () => ({
  PasswordStrength: () => null,
  scorePassword: () => 4,
}));
vi.mock("@/components/ui/ilwir/CompletionScene", () => ({ CompletionScene: () => null }));
vi.mock("@/components/auth/auth-shell", () => ({
  AuthShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  AuthField: ({
    placeholder,
    value,
    onChange,
  }: {
    placeholder?: string;
    value?: string;
    onChange?: (value: string) => void;
  }) => (
    <input
      aria-label={placeholder}
      value={value ?? ""}
      onChange={(event) => onChange?.(event.target.value)}
    />
  ),
  AuthPrimaryButton: ({ label, busy }: { label: string; busy?: boolean }) => (
    <button type="submit" data-testid="submit" disabled={busy}>
      {label}
    </button>
  ),
  AUTH_TOKENS: { ghostBtn: "" },
}));
vi.mock("framer-motion", () => ({
  motion: new Proxy(
    {},
    {
      get: () => ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    },
  ),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), message: vi.fn() } }));

import { Route as LoginRoute } from "@/routes/login";
import { Route as CallbackRoute } from "@/routes/auth.callback";
import { Route as SignupRoute } from "@/routes/signup";

const LoginPage = LoginRoute.options.component as React.ComponentType;
const CallbackPage = CallbackRoute.options.component as React.ComponentType;

function setLocation(url: string) {
  window.history.replaceState(null, "", url);
}

beforeEach(() => {
  harness.search = {};
  harness.navigate.mockReset();
  harness.signInWithOAuth.mockReset();
  harness.signInWithOAuth.mockResolvedValue({ error: null });
  harness.waitForOAuthSession.mockReset();
  harness.getSession.mockReset();
  harness.getSession.mockResolvedValue({ data: { session: null }, error: null });
  harness.exchangeCodeForSession.mockReset();
  harness.setSession.mockReset();
  setLocation("/login");
});

afterEach(() => {
  cleanup();
});

describe("login keeps a safe intended destination through OAuth", () => {
  function startGoogle() {
    render(<LoginPage />);
    fireEvent.click(screen.getByText("Continue with Google"));
  }

  it("forwards a public session destination as the callback next param", async () => {
    harness.search = { redirect: "/sessions/example" };
    startGoogle();
    await vi.waitFor(() => expect(harness.signInWithOAuth).toHaveBeenCalledTimes(1));

    const arg = harness.signInWithOAuth.mock.calls[0][1] as { redirect_uri: string };
    const redirectUri = new URL(arg.redirect_uri);
    expect(redirectUri.pathname).toBe("/auth/callback");
    expect(redirectUri.searchParams.get("next")).toBe("/sessions/example");
  });

  it("preserves a private invitation token inside the next param", async () => {
    harness.search = { redirect: "/sessions/example?invite=syntheticInviteToken" };
    startGoogle();
    await vi.waitFor(() => expect(harness.signInWithOAuth).toHaveBeenCalledTimes(1));

    const arg = harness.signInWithOAuth.mock.calls[0][1] as { redirect_uri: string };
    const redirectUri = new URL(arg.redirect_uri);
    expect(redirectUri.searchParams.get("next")).toBe("/sessions/example?invite=syntheticInviteToken");
    // The invitation must never leak into the provider-facing redirect host.
    expect(redirectUri.origin).toBe(window.location.origin);
  });

  it.each([
    "//evil.example/steal",
    "/\\evil.example",
    "https://evil.example/steal",
    "javascript:alert(1)",
    "  /sessions/example",
  ])("fails closed for the malformed destination %s", async (redirect) => {
    harness.search = { redirect };
    startGoogle();
    await vi.waitFor(() => expect(harness.signInWithOAuth).toHaveBeenCalledTimes(1));

    const arg = harness.signInWithOAuth.mock.calls[0][1] as { redirect_uri: string };
    const redirectUri = new URL(arg.redirect_uri);
    expect(redirectUri.searchParams.get("next")).toBeNull();
    expect(redirectUri.origin).toBe(window.location.origin);
  });
});

describe("callback continuation", () => {
  it("routes an authenticated user to the safe intended destination", async () => {
    setLocation("/auth/callback?next=%2Fsessions%2Fexample%3Finvite%3DsyntheticInviteToken");
    harness.waitForOAuthSession.mockResolvedValue({
      user: { id: "user-1", email: "qa@example.com", email_confirmed_at: "2026-11-05T00:00:00Z" },
    });

    render(<CallbackPage />);

    await vi.waitFor(() => expect(harness.navigate).toHaveBeenCalledTimes(1));
    const dest = harness.navigate.mock.calls[0][0];
    expect(dest.href).toBe("/sessions/example?invite=syntheticInviteToken");
    expect(dest.replace).toBe(true);
  });

  it("reports an expired email link truthfully instead of a cancellation", async () => {
    setLocation(
      "/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
    );

    render(<CallbackPage />);

    await vi.waitFor(() => expect(harness.navigate).toHaveBeenCalledTimes(1));
    const dest = harness.navigate.mock.calls[0][0];
    expect(dest.to).toBe("/login");
    expect(dest.search.oauth_error).toBe("access_denied");
    expect(dest.search.oauth_error_description).toContain("expired");
  });

  it("sends a callback with no session back to login without inventing a destination", async () => {
    setLocation("/auth/callback?code=synthetic-code");
    harness.exchangeCodeForSession.mockResolvedValue({ error: null });
    harness.waitForOAuthSession.mockResolvedValue(null);

    render(<CallbackPage />);

    await vi.waitFor(() => expect(harness.navigate).toHaveBeenCalledTimes(1));
    expect(harness.navigate.mock.calls[0][0]).toMatchObject({
      to: "/login",
      search: { oauth_error: "no_session" },
    });
  });
});

describe("expired-link copy on the login screen", () => {
  it("names the expired link instead of calling it a cancellation", async () => {
    setLocation(
      "/login?oauth_error=access_denied&oauth_error_description=Email+link+is+invalid+or+has+expired",
    );

    render(<LoginPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("expired");
    expect(alert.textContent).not.toContain("cancelled");
  });

  it("still reports a genuine cancellation as a cancellation", async () => {
    setLocation("/login?oauth_error=access_denied&oauth_error_description=User+cancelled+the+flow");

    render(<LoginPage />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("cancelled");
  });
});

// Override the actual window property, not happy-dom's unrelated Storage prototype.
function overrideAuthStorage(read: (key: string) => string | null): () => void {
  const previous = Object.getOwnPropertyDescriptor(window, "localStorage");
  const storage = window.localStorage;
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: read,
      setItem: storage.setItem.bind(storage),
      removeItem: storage.removeItem.bind(storage),
    },
  });
  return () => {
    if (previous) Object.defineProperty(window, "localStorage", previous);
    else Reflect.deleteProperty(window, "localStorage");
  };
}

// Production auth hotfix: optional metadata cannot make the login UI unusable.
describe("login with unavailable optional browser storage", () => {
  it("renders sign-in when storage reads throw", () => {
    const restore = overrideAuthStorage(() => {
      throw new DOMException("Storage denied", "SecurityError");
    });
    try {
      expect(() => window.localStorage.getItem("ilwir:auth:failed")).toThrow();
      render(<LoginPage />);
      expect(screen.getByText("Continue with Google")).toBeTruthy();
      expect(screen.getByText("Continue with Apple")).toBeTruthy();
    } finally {
      restore();
    }
  });

  it("shows cancelled OAuth recovery even when provider storage throws", async () => {
    setLocation("/login?oauth_error=access_denied");
    const restore = overrideAuthStorage(() => {
      throw new DOMException("Storage denied", "SecurityError");
    });
    try {
      render(<LoginPage />);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("cancelled");
      expect(alert.textContent).toMatch(/oauth sign-in/i);
    } finally {
      restore();
    }
  });

  it("does not trust an arbitrary stored provider label", async () => {
    setLocation("/login?oauth_error=access_denied");
    const restore = overrideAuthStorage((key) =>
      key === "ilwir:last_oauth_provider" ? "unrecognized-provider" : null,
    );
    try {
      render(<LoginPage />);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toMatch(/oauth sign-in/i);
      expect(alert.textContent).not.toContain("unrecognized-provider");
    } finally {
      restore();
    }
  });
});

describe("signup alias preserves only a validated internal destination", () => {
  const validate = SignupRoute.options.validateSearch as (input: Record<string, unknown>) => {
    redirect?: string;
  };
  const beforeLoad = SignupRoute.options.beforeLoad as unknown as (ctx: {
    search: { redirect?: string };
  }) => never;
  function alias(input: Record<string, unknown>) {
    try {
      beforeLoad({ search: validate(input) });
    } catch (result) {
      return result;
    }
    throw new Error("Expected signup alias redirect");
  }
  it.each(["/join/qa-session", "/session/qa-session/review?source=share"])(
    "preserves %s",
    (redirect) => {
      expect(alias({ redirect, tab: "signin" })).toEqual({
        to: "/login",
        search: { tab: "signup", redirect },
        replace: true,
      });
    },
  );
  it.each(["//evil.example", "https://evil.example", "/\\evil.example", 123])(
    "rejects %s",
    (redirect) => {
      expect(alias({ redirect })).toEqual({
        to: "/login",
        search: { tab: "signup" },
        replace: true,
      });
    },
  );
});

describe("Apple retry remains scoped to the safe return destination", () => {
  it("keeps the review target after a failed start and retries only on user click", async () => {
    harness.search = { redirect: "/session/qa-session/review" };
    harness.signInWithOAuth.mockRejectedValueOnce(new Error("network"));
    render(<LoginPage />);
    fireEvent.click(screen.getByText("Continue with Apple"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Check your connection");
    expect(harness.signInWithOAuth).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Continue with Apple"));
    await vi.waitFor(() => expect(harness.signInWithOAuth).toHaveBeenCalledTimes(2));
    const [provider, options] = harness.signInWithOAuth.mock.calls[1];
    expect(provider).toBe("apple");
    const url = new URL(options.redirect_uri);
    expect(url.origin).toBe(window.location.origin);
    expect(url.pathname).toBe("/auth/callback");
    expect(url.searchParams.get("next")).toBe("/session/qa-session/review");
    expect(harness.navigate).not.toHaveBeenCalled();
  });
});
