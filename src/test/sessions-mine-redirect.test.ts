/**
 * Verifies the deprecated /sessions/mine route redirects to /sessions
 * and preserves both `highlight` and `tab` search params intact.
 */
import { describe, it, expect } from "vitest";
import { Route } from "@/routes/sessions.mine";

type RedirectThrown = {
  to?: string;
  search?: Record<string, unknown>;
  replace?: boolean;
  options?: { to?: string; search?: Record<string, unknown>; replace?: boolean };
};

function runBeforeLoad(search: Record<string, unknown>): {
  to?: string;
  search?: Record<string, unknown>;
  replace?: boolean;
} {
  const beforeLoad = (
    Route.options as unknown as { beforeLoad: (ctx: { search: Record<string, unknown> }) => void }
  ).beforeLoad;
  try {
    beforeLoad({ search });
  } catch (thrown) {
    const t = thrown as RedirectThrown;
    // TanStack's redirect() may expose target on the thrown object directly or under `options`
    return {
      to: t.to ?? t.options?.to,
      search: t.search ?? t.options?.search,
      replace: t.replace ?? t.options?.replace,
    };
  }
  throw new Error("beforeLoad did not redirect");
}

describe("/sessions/mine redirect", () => {
  it("validates and forwards highlight + tab params", () => {
    const validated = (
      Route.options as unknown as {
        validateSearch: (s: Record<string, unknown>) => Record<string, unknown>;
      }
    ).validateSearch({ highlight: "abc-123", tab: "active", junk: 9 });
    expect(validated).toEqual({ highlight: "abc-123", tab: "active" });
  });

  it("redirects to /sessions preserving highlight and tab", () => {
    const r = runBeforeLoad({ highlight: "sess-1", tab: "upcoming" });
    expect(r.to).toBe("/sessions");
    expect(r.replace).toBe(true);
    expect(r.search).toEqual({ highlight: "sess-1", tab: "upcoming" });
  });

  it("redirects to /sessions preserving only highlight when tab missing", () => {
    const r = runBeforeLoad({ highlight: "sess-2" });
    expect(r.to).toBe("/sessions");
    expect(r.search).toEqual({ highlight: "sess-2" });
  });

  it("redirects to /sessions with empty search when neither param provided", () => {
    const r = runBeforeLoad({});
    expect(r.to).toBe("/sessions");
    expect(r.search).toEqual({});
  });
});
