// @vitest-environment happy-dom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  search: {} as { redirect?: string },
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useSearch: () => harness.search,
  }),
  useNavigate: () => vi.fn(),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/turnstile.functions", () => ({ verifyTurnstile: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
vi.mock("@/integrations/lovable/index", () => ({ lovable: { auth: {} } }));
vi.mock("@/lib/current-user", () => ({ currentUserId: async () => null }));
vi.mock("@/lib/legal-acceptance", () => ({ recordLegalAcceptance: vi.fn() }));
vi.mock("@/lib/next-step", () => ({ resolveNextStep: vi.fn() }));
vi.mock("@/lib/native-bridge", () => ({ safeIsCapacitor: () => false }));
vi.mock("@/lib/external-open", () => ({ detectInAppWebView: () => null, openExternal: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/auth/turnstile-widget", () => ({ TurnstileWidget: () => null }));
vi.mock("@/components/auth/PasswordStrength", () => ({
  PasswordStrength: () => null,
  scorePassword: () => 0,
}));
vi.mock("@/components/ui/ilwir/CompletionScene", () => ({ CompletionScene: () => null }));
vi.mock("@/components/auth/auth-shell", () => ({
  AuthShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  AuthField: () => <input />,
  AuthPrimaryButton: ({ label }: { label: string }) => <button>{label}</button>,
  AUTH_TOKENS: { ghostBtn: "" },
}));
vi.mock("framer-motion", () => ({
  motion: new Proxy({}, {
    get: () => ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  }),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { Route } from "@/routes/login";
import {
  __getPendingAnalyticsForTests,
  __resetAnalyticsBufferForTests,
  getAnalyticsBuffer,
} from "@/lib/analytics";

const LoginPage = Route.options.component as React.ComponentType;

beforeEach(() => {
  harness.search = {};
  window.history.replaceState(null, "", "/login");
  __resetAnalyticsBufferForTests();
});

afterEach(() => {
  cleanup();
  __resetAnalyticsBufferForTests();
});

describe("login deep-link analytics privacy", () => {
  it.each([
    ["/sessions/example?invite=syntheticQueryToken", "syntheticQueryToken"],
    ["/sessions/example?next=%2Fsessions%2Fprivate%3Finvite%3DsyntheticNestedToken", "syntheticNestedToken"],
    ["/sessions/syntheticPathToken#syntheticFragmentToken", "syntheticPathToken"],
    ["/sessions/example#syntheticFragmentToken", "syntheticFragmentToken"],
  ])("never emits or queues a private redirect from %s", (redirect, secret) => {
    harness.search = { redirect };
    const emitted: unknown[] = [];
    const listen = (event: Event) => emitted.push((event as CustomEvent).detail);
    window.addEventListener("ilwir:analytics", listen);
    try {
      render(<LoginPage />);
      const events = getAnalyticsBuffer().filter((event) => event.name === "auth.deeplink_login_landing");
      const queued = __getPendingAnalyticsForTests().filter((event) => event.name === "auth.deeplink_login_landing");
      expect(events).toHaveLength(1);
      expect(queued).toHaveLength(1);
      const recorded = JSON.stringify({ events, queued, emitted });
      expect(recorded).not.toContain(secret);
      expect(recorded).not.toContain(redirect);
    } finally {
      window.removeEventListener("ilwir:analytics", listen);
    }
  });

  it("keeps the landing event for an ordinary deep link and omits it without one", () => {
    harness.search = { redirect: "/sessions/example" };
    const view = render(<LoginPage />);
    expect(getAnalyticsBuffer().filter((event) => event.name === "auth.deeplink_login_landing")).toHaveLength(1);
    view.unmount();
    __resetAnalyticsBufferForTests();
    harness.search = {};
    render(<LoginPage />);
    expect(getAnalyticsBuffer().filter((event) => event.name === "auth.deeplink_login_landing")).toHaveLength(0);
  });
});
