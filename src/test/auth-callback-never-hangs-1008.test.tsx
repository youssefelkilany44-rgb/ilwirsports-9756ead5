/**
 * Auth matrix 2026-10-08 G8/F2: a malformed broker token made
 * supabase.auth.setSession THROW ("Invalid UTF-8 sequence"); go() had no catch,
 * so /auth/callback spun forever. It must always end on /login.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";

const navigate = vi.fn();
const setSession = vi.fn();
const report = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ options: opts }),
  useNavigate: () => navigate,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { setSession: (...a: any[]) => setSession(...a), exchangeCodeForSession: vi.fn() },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { onboarded: true } }) }) }) }),
  },
}));
vi.mock("@/components/ui/loading", () => ({ FullPageLoader: () => null }));
vi.mock("@/lib/error-reporter", () => ({ reportClientError: (...a: any[]) => report(...a) }));
vi.mock("@/lib/oauth-callback-session", () => ({
  waitForOAuthSession: async () => ({ user: { id: "u1" } }),
}));

async function mount(url: string) {
  window.history.replaceState(null, "", url);
  const mod: any = await import("@/routes/auth.callback");
  const Page = mod.Route.options.component;
  render(<Page />);
}

describe("/auth/callback never hangs", () => {
  beforeEach(() => {
    navigate.mockReset();
    setSession.mockReset();
    report.mockReset();
  });

  it("setSession throwing on a malformed token routes to /login with session_failed", async () => {
    setSession.mockRejectedValue(new Error("Invalid UTF-8 sequence"));
    await mount("/auth/callback#access_token=bad.bad.bad&refresh_token=r");
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const arg = navigate.mock.calls[0][0];
    expect(arg.to).toBe("/login");
    expect(arg.search.oauth_error).toBe("session_failed");
    expect(report).toHaveBeenCalled();
  });

  it("a good session navigates with href+replace (no stale ?next= carried)", async () => {
    setSession.mockResolvedValue({ error: null });
    await mount("/auth/callback?next=%2Fstore%3Fsort%3Dnew#access_token=a.b.c&refresh_token=r");
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const arg = navigate.mock.calls[0][0];
    expect(arg.replace).toBe(true);
    expect(arg.href).toBe("/store?sort=new");
    expect(arg.search).toBeUndefined();
  });
});
