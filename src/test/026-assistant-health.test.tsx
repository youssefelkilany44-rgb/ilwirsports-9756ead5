/**
 * Spec 026 T060 (FR-060) — Settings → Connected accounts must tell the truth
 * about an assistant connection: connected, expired, or never.
 *
 * The only evidence we have is `mcp_tool_calls`, so "expired" is never a guess
 * about a token: it is either the server reporting that the most recent call
 * was refused as unauthenticated, or a last success old enough that the sign-in
 * has almost certainly lapsed. Both cases must lead to plain reconnect steps,
 * and neither may be shown when we could not look at all.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
  status: {
    connected: false,
    lastUsedAt: null,
    lastOkAt: null,
    lastErrorCode: null,
    calls30d: 0,
    unknown: false,
  } as Record<string, unknown>,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children, to, ...props }: any) => React.createElement("a", { href: to, ...props }, children),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: h.status, isLoading: false }),
}));
vi.mock("@/lib/mcp-connection.functions", () => ({
  getMyAssistantStatus: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUserIdentities: async () => ({ data: { identities: [] } }),
      unlinkIdentity: async () => ({ error: null }),
    },
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: vi.fn() } } }));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => React.createElement("a", { href: "/profile" }, "Back"),
}));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { describeAssistantStatus } from "@/lib/assistant-status";
import { AssistantReconnectSteps } from "@/components/settings/AssistantReconnectSteps";
import { Route } from "@/routes/settings.account.connections";

const base = {
  connected: false,
  lastUsedAt: null as string | null,
  lastOkAt: null as string | null,
  lastErrorCode: null as string | null,
  calls30d: 0,
  unknown: false,
};

const NOW = new Date("2026-10-28T09:00:00.000Z");

afterEach(cleanup);
beforeEach(() => {
  vi.useRealTimers();
  h.status = { ...base };
});

describe("describeAssistantStatus — the three connection states", () => {
  it("says 'never' when no assistant action has ever been recorded", () => {
    const d = describeAssistantStatus({ ...base }, false);
    expect(d.tone).toBe("never");
    expect(d.badge).toBe("Not connected");
  });

  it("says 'expired' when the most recent call was refused as unauthenticated", () => {
    const d = describeAssistantStatus(
      {
        ...base,
        connected: true,
        lastUsedAt: "2026-10-27T10:00:00.000Z",
        lastOkAt: "2026-10-26T10:00:00.000Z",
        lastErrorCode: "unauthenticated",
      },
      false,
    );
    expect(d.tone).toBe("expired");
    expect(d.badge).toBe("Reconnect");
    expect(d.label.toLowerCase()).toContain("sign-in has expired");
  });

  it("says 'expired' when the last success is older than the 30-day window", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const d = describeAssistantStatus(
      {
        ...base,
        connected: true,
        lastUsedAt: "2026-08-01T10:00:00.000Z",
        lastOkAt: "2026-08-01T10:00:00.000Z",
        calls30d: 0,
      },
      false,
    );
    expect(d.tone).toBe("expired");
    expect(d.badge).toBe("Reconnect");
    expect(d.detail.toLowerCase()).toContain("no assistant activity since");
  });

  it("stays 'connected' when the last success is inside the window", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const d = describeAssistantStatus(
      {
        ...base,
        connected: true,
        lastUsedAt: "2026-10-20T10:00:00.000Z",
        lastOkAt: "2026-10-20T10:00:00.000Z",
        calls30d: 3,
      },
      false,
    );
    expect(d.tone).toBe("connected");
    expect(d.detail).toContain("3 actions");
  });

  it("never claims expiry when it could not look", () => {
    // Negative control for the whole feature: an absent service role must not
    // become "expired" or "never" — we do not know, and the copy says so.
    for (const s of [undefined, { ...base, unknown: true, lastErrorCode: null }]) {
      const d = describeAssistantStatus(s, false);
      expect(d.tone).toBe("unknown");
      expect(d.badge).not.toBe("Reconnect");
      expect(d.label.toLowerCase()).not.toContain("expired");
    }
  });
});

describe("AssistantReconnectSteps", () => {
  it("gives the plain path and the callback deadline", () => {
    render(<AssistantReconnectSteps />);
    const steps = screen.getByRole("list", { name: "Reconnect steps" });
    const text = steps.textContent ?? "";
    expect(text).toContain("Connectors");
    expect(text).toContain("ILWIR");
    expect(text).toContain("Reconnect");
    expect(text).toMatch(/within 2 minutes/i);
    expect(text).toMatch(/callback is still listening/i);
    expect(within(steps).getAllByRole("listitem")).toHaveLength(3);
  });
});

describe("Settings → Connected accounts renders the state it was given", () => {
  const renderPage = () => {
    const Page = Route.options.component as React.ComponentType;
    return render(<Page />);
  };

  it("shows reconnect steps when the connection has expired", async () => {
    h.status = {
      ...base,
      connected: true,
      lastUsedAt: "2026-10-27T10:00:00.000Z",
      lastOkAt: "2026-10-26T10:00:00.000Z",
      lastErrorCode: "unauthenticated",
    };
    renderPage();
    await waitFor(() =>
      expect(screen.getByText("Your assistant's sign-in has expired")).toBeTruthy(),
    );
    expect(screen.getByRole("list", { name: "Reconnect steps" }).textContent).toMatch(
      /within 2 minutes/i,
    );
  });

  it("does not show reconnect steps for a healthy connection", async () => {
    h.status = {
      ...base,
      connected: true,
      lastUsedAt: new Date().toISOString(),
      lastOkAt: new Date().toISOString(),
      calls30d: 2,
    };
    renderPage();
    await waitFor(() => expect(screen.getByText("Connected")).toBeTruthy());
    expect(screen.queryByRole("list", { name: "Reconnect steps" })).toBeNull();
  });
});
