// @vitest-environment happy-dom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  search: {} as { redirect?: string; tab?: string; oauth_error?: string },
  navigate: vi.fn(),
  signInWithPassword: vi.fn(),
  getSession: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useSearch: () => harness.search,
  }),
  useNavigate: () => harness.navigate,
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      signInWithPassword: harness.signInWithPassword,
      signUp: vi.fn(),
      getSession: harness.getSession,
      signOut: harness.signOut,
      resend: vi.fn(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));
vi.mock("@/integrations/lovable/index", () => ({
  lovable: { auth: { signInWithOAuth: vi.fn(async () => ({ error: null })) } },
}));
vi.mock("@/lib/current-user", () => ({
  currentUserId: async () => null,
  currentSession: async () => null,
}));
vi.mock("@/lib/legal-acceptance", () => ({ recordLegalAcceptance: vi.fn() }));
vi.mock("@/lib/next-step", () => ({ resolveNextStep: () => "/sessions" }));
vi.mock("@/lib/native-bridge", () => ({ safeIsCapacitor: () => false }));
vi.mock("@/lib/external-open", () => ({ detectInAppWebView: () => null, openExternal: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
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

import { Route } from "@/routes/login";

const LoginPage = Route.options.component as React.ComponentType;

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "qa.recovery@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "synthetic-password-1" },
  });
}

beforeEach(() => {
  harness.search = {};
  harness.navigate.mockReset();
  harness.signInWithPassword.mockReset();
  harness.getSession.mockReset();
  harness.signOut.mockReset();
  harness.signOut.mockResolvedValue({ error: null });
  window.history.replaceState(null, "", "/login");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("login recovery", () => {
  it("clears the busy state on a resolved success and never shows recovery", async () => {
    harness.signInWithPassword.mockResolvedValue({
      data: { user: { email_confirmed_at: "2026-11-05T00:00:00Z" }, session: null },
      error: null,
    });

    render(<LoginPage />);
    fillCredentials();
    fireEvent.click(screen.getByTestId("submit"));

    await screen.findByTestId("submit");
    await vi.waitFor(() => {
      expect(screen.getByTestId("submit")).not.toBeDisabled();
    });
    expect(screen.queryByTestId("auth-recovery")).toBeNull();
  });

  it("recovers from a rejected provider promise instead of staying busy", async () => {
    harness.signInWithPassword.mockRejectedValue(new TypeError("Failed to fetch"));

    render(<LoginPage />);
    fillCredentials();
    fireEvent.click(screen.getByTestId("submit"));

    const panel = await screen.findByTestId("auth-recovery");
    expect(panel.textContent).toContain("Sign-in didn't finish");
    expect(panel.textContent).toContain("nothing was created");
    expect(screen.getByTestId("submit")).not.toBeDisabled();
  });

  it("treats an aborted request as a recoverable cancellation", async () => {
    const aborted = Object.assign(new Error("The operation was aborted."), {
      name: "AbortError",
    });
    harness.signInWithPassword.mockRejectedValue(aborted);

    render(<LoginPage />);
    fillCredentials();
    fireEvent.click(screen.getByTestId("submit"));

    const panel = await screen.findByTestId("auth-recovery");
    expect(panel.textContent).toContain("Sign-in didn't finish");
    expect(screen.getByTestId("submit")).not.toBeDisabled();
  });

  it("exposes check and restart controls after 20 seconds without resubmitting", async () => {
    vi.useFakeTimers();
    harness.signInWithPassword.mockReturnValue(new Promise(() => {}));
    harness.getSession.mockResolvedValue({ data: { session: null } });

    render(<LoginPage />);
    fillCredentials();
    fireEvent.click(screen.getByTestId("submit"));
    // Let happy-dom's queued form submission run so the 20-second timer exists
    // before the clock is advanced.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(harness.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("auth-recovery")).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });

    const panel = screen.getByTestId("auth-recovery");
    expect(panel.textContent).toContain("Still working");
    expect(panel.textContent).toContain("Check again");
    expect(panel.textContent).toContain("Start over");
    // The unresolved request must not be repeated on the user's behalf.
    expect(harness.signInWithPassword).toHaveBeenCalledTimes(1);
  });

  it("ignores a superseded late completion after the user starts over", async () => {
    vi.useFakeTimers();
    let settle: ((value: unknown) => void) | null = null;
    harness.signInWithPassword.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );

    render(<LoginPage />);
    fillCredentials();
    fireEvent.click(screen.getByTestId("submit"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(20_000);
    });

    fireEvent.click(screen.getByText("Start over"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    // The stale request now completes successfully. It must not navigate or
    // announce a success the user never saw.
    await act(async () => {
      settle?.({ data: { user: { email_confirmed_at: "2026-11-05T00:00:00Z" } }, error: null });
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(harness.navigate).not.toHaveBeenCalled();
    expect(screen.getByTestId("submit")).not.toBeDisabled();
  });

  it("submits only once for a repeated click", async () => {
    let settle: ((value: unknown) => void) | null = null;
    harness.signInWithPassword.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );

    render(<LoginPage />);
    fillCredentials();
    const submit = screen.getByTestId("submit");
    fireEvent.click(submit);
    fireEvent.click(submit);
    await Promise.resolve();

    expect(harness.signInWithPassword).toHaveBeenCalledTimes(1);
    // TS narrows a `let` assigned inside a Promise executor to null; widen it back.
    (settle as ((value: unknown) => void) | null)?.({ data: { user: { email_confirmed_at: "2026-11-05T00:00:00Z" } }, error: null });
    await Promise.resolve();
  });
});
