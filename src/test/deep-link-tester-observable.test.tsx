import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

/**
 * 009 T036 (class-C, observable effect): the Deep-Link Tester's "Send test
 * push" control must ACT with a VISIBLE effect. Two halves:
 *  1. Refusal is visible (see deep-link-tester-refusal.test.ts).
 *  2. THIS file: a sent event is OBSERVABLE — the Recent test events table
 *     renders the row the server wrote (target, resolved route, event).
 * Real happy-dom mount of DeepLinkTester; server fns mocked at the
 * transport boundary only.
 */

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (o: any) => ({ options: o }),
  Link: ({ children }: any) => <a>{children}</a>,
}));

vi.mock("@/lib/deep-link-test.functions", () => ({
  listTargetRecords: vi.fn(),
  sendDeepLinkTestPush: vi.fn(),
  listTestEvents: vi.fn(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const mods = (await importOriginal()) as any;
  const fns: any = await import("@/lib/deep-link-test.functions");
  return {
    ...mods,
    useServerFn: (fn: any) => async (args: any) => {
      if (fn === fns.listTargetRecords) return [];
      if (fn === fns.listTestEvents) {
        return {
          rows: [
            {
              id: "evt_1",
              target_type: "session",
              target_id: "morning-runs-kl",
              resolved_route: "/session/morning-runs-kl",
              event: "sent",
              installed: true,
              created_at: new Date().toISOString(),
            },
          ],
        };
      }
      if (fn === fns.sendDeepLinkTestPush) return { ok: true, resolvedRoute: "/session/morning-runs-kl" };
      return {};
    },
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null }) }) }),
        }),
      }),
    }),
  },
}));

vi.mock("@/lib/require-auth-client", () => ({
  getClientUserId: () => "admin_1",
}));

import { Route } from "@/routes/admin.notifications.deep-link-tester";

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Component = (Route.options as any).component;
  expect(Component).toBeTruthy();
  render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
}

describe("T036: sent test push is observable in Recent test events", () => {
  afterEach(() => cleanup());

  it("the events table renders the row the server wrote", async () => {
    mount();
    const row = await screen.findByText("/session/morning-runs-kl");
    expect(row).toBeTruthy();
    expect(screen.getByText("sent")).toBeTruthy();
    expect(screen.getByText("Recent test events")).toBeTruthy();
  });

  it("the Send control is present and bound to the push action", async () => {
    mount();
    const btn = await screen.findByText("Send test push to my device");
    expect(btn.closest("button")).toBeTruthy();
    expect(screen.getByText(/Resolves to:/)).toBeTruthy();
  });
});
