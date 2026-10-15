/**
 * PHD5-007 regression guard — guest /membership/billing Error Boundary.
 *
 * Live symptom (Phase D5, 2026-10-15, browser): a signed-out visitor opening
 * /membership/billing fell into the route error boundary — "Something went
 * wrong" — instead of a sign-in prompt. `BillingPage` fired
 * `getMyBillingHistory` / `getMyMembershipDetail` unconditionally; both reject
 * for a guest, the route has no errorComponent, so the rejection surfaced as a
 * generic crash.
 *
 * Contrast: /orders gates on `useIsAuthLapsed()` + `authConfirmed && !user` and
 * renders <AuthLapseEmpty />. Billing must do the same, and must NOT run the
 * billing queries for a guest.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";

const auth = vi.hoisted(() => ({
  value: { user: null as null | { id: string }, authConfirmed: true },
}));
const lapse = vi.hoisted(() => ({ value: false }));
const queries = vi.hoisted(() => ({ calls: [] as unknown[] }));

vi.mock("@/lib/membership-admin.functions", () => ({
  getMyBillingHistory: vi.fn(),
  getMyMembershipDetail: vi.fn(),
}));
vi.mock("@/lib/membership-lifecycle-runtime.functions", () => ({
  cancelMyMembershipAtPeriodEnd: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    useQuery: vi.fn((opts: { queryKey: unknown[]; enabled?: boolean }) => {
      queries.calls.push({ queryKey: opts.queryKey, enabled: opts.enabled });
      return { data: undefined, isLoading: false, isError: false };
    }),
    useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })),
    useQueryClient: vi.fn(() => ({ invalidateQueries: vi.fn() })),
  };
});
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => opts,
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => lapse.value }));
vi.mock("@/lib/auth", () => ({ useAuth: () => auth.value }));
vi.mock("@/hooks/use-membership", () => ({
  useMembership: () => ({ tier: "free", isResolved: true, isError: false }),
}));
vi.mock("@/components/AuthLapseEmpty", () => ({
  AuthLapseEmpty: ({ description }: { description?: string }) => (
    <div data-testid="sign-in-state">{description ?? "Your session expired."}</div>
  ),
}));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => <button type="button">Back</button>,
}));

import { Route } from "@/routes/membership.billing";

const BillingPage = (Route as unknown as { component: React.FC }).component;

beforeEach(() => {
  vi.clearAllMocks();
  queries.calls.length = 0;
  auth.value = { user: null, authConfirmed: true };
  lapse.value = false;
});
afterEach(() => cleanup());

describe("PHD5-007 — /membership/billing guest gate", () => {
  it("shows the sign-in state for a confirmed signed-out visitor (never a crash)", () => {
    render(<BillingPage />);

    expect(screen.getByTestId("sign-in-state")).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/something went wrong/i);
    expect(document.body.textContent ?? "").not.toMatch(/no active membership/i);
  });

  it("does not run the billing queries for a guest", () => {
    render(<BillingPage />);

    const billingQueries = queries.calls.filter((c) => {
      const key = (c as { queryKey: unknown[] }).queryKey?.[0];
      return key === "my-billing" || key === "my-membership-detail-billing";
    });
    expect(billingQueries.length).toBeGreaterThan(0);
    for (const q of billingQueries) {
      expect((q as { enabled?: boolean }).enabled).toBe(false);
    }
  });

  it("shows the sign-in state when the session has lapsed", () => {
    lapse.value = true;
    auth.value = { user: { id: "u1" }, authConfirmed: true };
    render(<BillingPage />);

    expect(screen.getByTestId("sign-in-state")).toBeInTheDocument();
  });

  it("still renders the billing surface for a signed-in user", () => {
    auth.value = { user: { id: "u1" }, authConfirmed: true };
    render(<BillingPage />);

    expect(screen.queryByTestId("sign-in-state")).not.toBeInTheDocument();
    expect(document.body.textContent ?? "").toMatch(/Billing/);
  });
});
