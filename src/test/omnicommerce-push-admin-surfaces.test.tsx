import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";

const state = vi.hoisted(() => ({
  queries: new Map<string, { data?: unknown; isError?: boolean }>(),
  serverFunctions: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (handler: unknown) => handler,
    };
    return chain;
  },
  useServerFn: (fn: unknown) => {
    // The diagnostics module is intentionally real. A deleted export must fail
    // at the page consumer instead of being supplied by a permissive mock.
    if (typeof fn !== "function") throw new Error("Missing server function export");
    state.serverFunctions(fn);
    return fn;
  },
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => ({
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
    ...state.queries.get(JSON.stringify(queryKey)),
  }),
}));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: vi.fn() }));
vi.mock("@/lib/fcm-registration.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/fcm-registration.server")>()),
  cleanupRejectedFcmRegistration: vi.fn(),
}));
vi.mock("@/lib/campaigns.functions", () => ({
  listMonitoring: vi.fn(),
  listRecentFailures: vi.fn(),
  cancelCampaign: vi.fn(),
  logMonitoringExport: vi.fn(),
}));
vi.mock("@/lib/notification-events.functions", () => ({
  listNotificationEvents: vi.fn(),
  listEventNotifications: vi.fn(),
}));
vi.mock("@/lib/fcm.functions", () => ({ getFcmStatus: vi.fn() }));

import { Route as DiagnosticsRoute } from "@/routes/admin.push-diagnostics";
import { Route as MonitoringRoute } from "@/routes/admin.notifications.monitoring";
import * as actualDiagnostics from "@/lib/push-diagnostics.functions";

const Diagnostics = DiagnosticsRoute.options.component as ComponentType;
const Monitoring = MonitoringRoute.options.component as ComponentType;
const stamp = "2026-11-25T00:00:00Z";

beforeEach(() => {
  state.queries.clear();
  state.serverFunctions.mockClear();
  state.queries.set(JSON.stringify(["admin", "fcm-tokens"]), {
    data: [
      {
        id: "registration",
        user_id: "actor",
        handle: "admin",
        display_name: "Administrator",
        token_tail: "fixture-tail",
        platform: "web",
        user_agent: null,
        last_seen_at: stamp,
        created_at: stamp,
        valid: true,
        last_attempt_at: stamp,
        last_attempt_ok: true,
        last_attempt_error: null,
      },
    ],
  });
  state.queries.set(JSON.stringify(["admin", "push-attempts", 100, false]), {
    data: [
      {
        id: "legacy",
        user_id: "actor",
        handle: "admin",
        token_tail: "fixture-tail",
        platform: "web",
        category: "general",
        title: "Legacy probe",
        source: "legacy",
        ok: true,
        status_code: 200,
        error: null,
        invalid_token: false,
        created_at: stamp,
      },
    ],
  });
  state.queries.set(JSON.stringify(["mon-list"]), {
    data: { campaigns: [], trend24h: [], total_campaigns: 0 },
  });
  state.queries.set(JSON.stringify(["mon-failures"]), { data: { rows: [] } });
});
afterEach(cleanup);

describe("actual admin push page consumers", () => {
  it("imports the actual diagnostics exports and links to the own-registration self-test", () => {
    render(<Diagnostics />);
    expect(state.serverFunctions).toHaveBeenCalledWith(actualDiagnostics.listUserFcmTokens);
    expect(state.serverFunctions).toHaveBeenCalledWith(actualDiagnostics.probeFcmTokens);
    expect(screen.getByRole("link", { name: "Open own-device tester" })).toHaveAttribute(
      "href",
      "/admin/notifications/deep-link-tester",
    );
    expect(screen.getByRole("link", { name: "View campaign receipts" })).toHaveAttribute(
      "href",
      "/admin/notifications/monitoring",
    );
    expect(screen.queryByRole("button", { name: /dispatch|test push/i })).toBeNull();
  });

  it("labels registration presence and legacy success without asserting device delivery", () => {
    render(<Diagnostics />);
    expect(screen.getByText("Registered", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("1 reported success")).toBeInTheDocument();
    expect(screen.getAllByText("legacy success")).toHaveLength(2);
    expect(screen.getByText("Legacy resend blocked")).toBeInTheDocument();
    expect(screen.queryByText(/^valid$|^delivered$/i)).toBeNull();
  });

  it("shows unavailable reads instead of successful empty inventories", () => {
    state.queries.set(JSON.stringify(["admin", "fcm-tokens"]), { isError: true });
    state.queries.set(JSON.stringify(["admin", "push-attempts", 100, false]), { isError: true });
    render(<Diagnostics />);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(screen.queryByText("No devices.")).toBeNull();
    expect(screen.queryByText("No attempts recorded yet.")).toBeNull();
  });

  it("routes monitoring tests to canonical receipts without the legacy full-pipeline success action", () => {
    render(<Monitoring />);
    expect(screen.getByRole("link", { name: "Test my registered device" })).toHaveAttribute(
      "href",
      "/admin/notifications/deep-link-tester",
    );
    expect(screen.queryByRole("button", { name: /test.*pipeline|send.*test/i })).toBeNull();
    expect(screen.queryByText(/Pipeline test OK/)).toBeNull();
  });
});
