import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
  status: { connected: false, lastUsedAt: null, calls30d: 0, unknown: false },
  getMyAssistantStatus: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children, to, ...props }: any) => React.createElement("a", { href: to, ...props }, children),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: h.status, isLoading: false }),
}));
vi.mock("@/lib/mcp-connection.functions", () => ({
  getMyAssistantStatus: (...args: unknown[]) => h.getMyAssistantStatus(...args),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUserIdentities: async () => ({ data: { identities: [] } }), unlinkIdentity: async () => ({ error: null }) } },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: vi.fn() } } }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => React.createElement("a", { href: "/profile" }, "Back") }));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { Route } from "@/routes/settings.account.connections";

afterEach(cleanup);
beforeEach(() => {
  h.status = { connected: false, lastUsedAt: null, calls30d: 0, unknown: false };
  h.getMyAssistantStatus.mockReset();
});

describe("T148 assistant connector guide", () => {
  it("explains MCP capabilities, tools by role, and a safe example prompt for each role", async () => {
    const Page = Route.options.component as React.ComponentType;
    render(<Page />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "AI assistants" })).toBeTruthy());

    expect(screen.getByRole("heading", { name: /ILWIR MCP guide/i })).toBeTruthy();
    expect(screen.getByText(/signed-in ILWIR account/i)).toBeTruthy();

    for (const role of ["Player", "Host", "Staff", "Admin"]) {
      expect(screen.getByRole("heading", { name: role })).toBeTruthy();
      expect(screen.getByText(new RegExp(`Example prompt for ${role}`, "i"))).toBeTruthy();
    }

    for (const tool of [
      "get_session_reviews",
      "host_request_reviews",
      "admin_reviews_moderate",
      "share_article",
      "admin_article_comments_moderate",
    ]) {
      expect(screen.getAllByText(tool).length).toBeGreaterThan(0);
    }

    expect(screen.getByText(/two reminders/i)).toBeTruthy();
    expect(screen.getByText(/only when the server confirms staff access/i)).toBeTruthy();
  });
});

describe("W3b staff and admin tool lists are distinct and accurate per role", () => {
  it("the Admin card lists only admin-role tools, not the shared staff moderation tools", async () => {
    const Page = Route.options.component as React.ComponentType;
    render(<Page />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "AI assistants" })).toBeTruthy());

    const staffCard = screen.getByRole("article", { name: "Staff" });
    const adminCard = screen.getByRole("article", { name: "Admin" });

    // Negative control: the staff moderation tools do not appear on the Admin card.
    expect(within(adminCard).queryByText("admin_reviews_moderate")).toBeNull();
    expect(within(adminCard).queryByText("admin_article_comments_moderate")).toBeNull();
    // Positive control: the Admin card names its own admin-role tools.
    expect(within(adminCard).getByText("admin_user_action")).toBeTruthy();
    expect(within(staffCard).getByText("admin_reviews_moderate")).toBeTruthy();
  });

  it("no tool name appears in more than one role card", async () => {
    const Page = Route.options.component as React.ComponentType;
    render(<Page />);
    await waitFor(() => expect(screen.getByRole("heading", { name: "AI assistants" })).toBeTruthy());

    const names = ["Player", "Host", "Staff", "Admin"].flatMap((role) => {
      const card = screen.getByRole("article", { name: role });
      return Array.from(card.querySelectorAll("code")).map((c) => c.textContent ?? "");
    });
    expect(names.length).toBe(new Set(names).size);
  });
});
