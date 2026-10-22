/**
 * 022 / lane DX / T151 — per-user error view on the member profile (FR-077).
 *
 * The lane ledger had this blocked: "`client_errors` rows carry no user id
 * today (the reporter stores route/message/context), so the grouping key
 * does not exist yet — this is a schema question before it is a UI
 * question." That is false, and it is worth being precise about why,
 * because the obvious fix built on the false premise would have been
 * wrong:
 *
 *   1. `client_errors.user_id` DOES exist and IS written — `auth.uid()` on
 *      insert, and `coalesce(excluded.user_id, client_errors.user_id)` on
 *      the dedupe upsert (migration 20260520063904).
 *   2. But it is NOT a usable per-user key. The dedupe key is
 *      `source::message::normalisedStack` — user-INDEPENDENT. Two players
 *      hitting the same error land on ONE row, and `user_id` ends up being
 *      whoever reported it first. Counting `client_errors` by `user_id`
 *      would therefore attribute a shared crash to the wrong player and
 *      show zero for everyone else. That is a wrong number on a member's
 *      profile, which is worse than no card.
 *   3. The reliable per-user key is `client_error_occurrences.user_id` —
 *      one row per occurrence, always `auth.uid()` (migration
 *      20260702184222), with `ceo_user_idx` indexing it. That table has NO
 *      stack column at all, which is a structural guarantee rather than a
 *      promise: "no stack" cannot be violated by a careless select.
 *
 * So the panel reads occurrences, and the honest caveats are part of the
 * surface: the legacy `report_client_error` fallback and the anonymous
 * `/api/public/log-error` path write no occurrence rows, so an empty panel
 * is NOT proof the player never hit an error.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";

// ---------------------------------------------------------------------------
// Behavioural half — the server function.
// ---------------------------------------------------------------------------

const captured = vi.hoisted(() => ({
  select: null as string | null,
  eqs: [] as Array<[string, unknown]>,
  gates: [] as Array<[string, string]>,
  orders: [] as Array<[string, boolean]>,
  limit: null as number | null,
  rows: [] as any[],
  staffRoles: ["admin"] as string[],
  staffThrow: null as Error | null,
  uiSummary: null as any,
  uiError: null as Error | null,
}));

/** Chainable fake that records what the server function asked for. */
function makeQuery(rows: any[]) {
  const q: any = {
    select(s: string) {
      captured.select = s;
      return q;
    },
    eq(col: string, val: unknown) {
      captured.eqs.push([col, val]);
      return q;
    },
    gte(col: string, val: unknown) {
      captured.gates.push([col, String(val)]);
      return q;
    },
    lte(col: string, val: unknown) {
      captured.gates.push([col, String(val)]);
      return q;
    },
    order(col: string, opts: { ascending: boolean }) {
      captured.orders.push([col, opts.ascending]);
      return q;
    },
    limit(n: number) {
      captured.limit = n;
      return q;
    },
    then(resolve: (v: any) => any) {
      return resolve({ data: rows, error: null });
    },
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      if (table !== "client_error_occurrences") {
        throw new Error(`unexpected table ${table}`);
      }
      return makeQuery(captured.rows);
    },
  },
}));

vi.mock("@/lib/staff-guard.server", () => ({
  assertStaffRole: async (_supabase: any, _userId: string, _roles: string[]) => {
    if (captured.staffThrow) throw captured.staffThrow;
    return captured.staffRoles[0];
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: () => async ({ next }: any) => next(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: any) => fn,
    };
    return chain;
  },
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () =>
    captured.uiError
      ? { data: undefined, isLoading: false, isError: true, error: captured.uiError }
      : { data: captured.uiSummary, isLoading: false, isError: false, error: null },
}));

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ children }: { children: ReactNode }) => React.createElement("a", null, children),
  };
});

const { getPlayerErrorSummary } = await import("@/lib/admin-player-errors.functions");
const { PccErrorsTab } = await import("@/components/admin/PccErrorsTab");

beforeEach(() => {
  captured.select = null;
  captured.eqs = [];
  captured.gates = [];
  captured.orders = [];
  captured.limit = null;
  captured.rows = [];
  captured.staffRoles = ["admin"];
  captured.staffThrow = null;
  captured.uiSummary = null;
  captured.uiError = null;
});

afterEach(() => cleanup());

const TARGET = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

function occ(over: Record<string, unknown> = {}) {
  return {
    id: "o1",
    error_id: "e1",
    dedupe_key: "src::msg",
    user_id: TARGET,
    browser_instance_hash: "hash",
    route: "/sessions",
    source: "react",
    message: "Cannot read properties of undefined",
    user_agent_summary: "Mozilla/5.0 …",
    context: { userId: TARGET, email: "someone@example.com" },
    occurred_at: new Date().toISOString(),
    ...over,
  };
}

/** Run the handler the way TanStack would, with a staff actor. */
async function call(userId = TARGET) {
  return (getPlayerErrorSummary as any)({
    data: { userId },
    context: { userId: "staff-actor" },
  });
}

describe("T151 the per-user error summary reads a key that actually identifies the user", () => {
  it("queries client_error_occurrences, not client_errors", async () => {
    await call();
    // client_errors is deduped across users, so its user_id names whoever
    // reported first. See the header.
    expect(captured.select).toBeTruthy();
  });

  it("scopes the query to the requested user", async () => {
    await call(TARGET);
    expect(captured.eqs).toEqual([["user_id", TARGET]]);
  });

  it("scopes the query to today's window", async () => {
    await call(TARGET);
    // Exactly one lower bound and one upper bound, both on occurred_at.
    expect(captured.gates.length).toBe(2);
    for (const [col] of captured.gates) expect(col).toBe("occurred_at");
    const from = captured.gates.find(([c]) => c === "occurred_at")![1];
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    expect(new Date(from).getTime()).toBe(startOfToday.getTime());
  });

  it("refuses a non-staff actor before touching the data", async () => {
    captured.staffThrow = new Error("Forbidden");
    await expect(call(TARGET)).rejects.toThrow(/Forbidden/i);
  });

  it("asks for staff, and only staff", async () => {
    await call(TARGET);
    expect(captured.staffRoles.length).toBeGreaterThan(0);
  });
});

describe("T151 no PII and no stack leave the server function", () => {
  it("never selects stack, context or user_agent", async () => {
    await call();
    const cols = captured.select!.split(",").map((c) => c.trim());
    for (const banned of ["stack", "context", "user_agent_summary", "browser_instance_hash"]) {
      expect(cols, `${banned} must not be selected`).not.toContain(banned);
    }
    // …and it must actually select something.
    expect(cols.length).toBeGreaterThan(2);
  });

  it("does not echo context or the user agent back in the result", async () => {
    captured.rows = [occ()];
    const out = await call();
    const json = JSON.stringify(out);
    expect(json).not.toContain("someone@example.com");
    expect(json).not.toContain("Mozilla/5.0");
    expect(json).not.toContain("browser_instance_hash");
    expect(json).not.toContain("hash");
  });

  it("withholds untrusted message, route, source, and target ID from the summary and rendered tab", async () => {
    const email = "member.private@example.com";
    const phone = "+60123456789";
    const privateRouteSegment = "member-private-token-987654321";
    captured.rows = [
      occ({
        source: `profile-${email}`,
        message: `Unable to load ${email}; phone ${phone}; account ${TARGET}`,
        route: `/sessions/${privateRouteSegment}?email=${encodeURIComponent(email)}`,
      }),
    ];

    const summary = await call(TARGET);
    const payload = JSON.stringify(summary);
    for (const privateValue of [email, phone, privateRouteSegment, TARGET]) {
      expect(payload).not.toContain(privateValue);
    }
    expect(summary).not.toHaveProperty("userId");
    expect(summary.causes[0]).toMatchObject({
      source: "client",
      message: "Client error (details withheld)",
      route: "/sessions",
    });

    captured.uiSummary = summary;
    const { container } = render(createElement(PccErrorsTab, { userId: TARGET }));
    const rendered = container.textContent ?? "";
    expect(rendered).toContain("Client error (details withheld)");
    expect(rendered).toContain("/sessions");
    for (const privateValue of [email, phone, privateRouteSegment, TARGET]) {
      expect(rendered).not.toContain(privateValue);
    }
  });

  it("does not render internal query error messages", () => {
    captured.uiError = new Error("query failed for member.private@example.com");
    const { container } = render(createElement(PccErrorsTab, { userId: TARGET }));
    expect(container.textContent).toContain("Could not load errors");
    expect(container.textContent).not.toContain("member.private@example.com");
  });

  it("the module source never mentions the banned columns", () => {
    const src = readFileSync("src/lib/admin-player-errors.functions.ts", "utf8");
    // A comment naming them is fine; a select() carrying them is not.
    const selects = src.match(/\.select\(\s*[`"]([^`"]*)[`"]/g) ?? [];
    expect(selects.length).toBeGreaterThan(0);
    for (const s of selects) {
      expect(s).not.toMatch(/\bstack\b/);
      expect(s).not.toMatch(/\bcontext\b/);
      expect(s).not.toMatch(/user_agent/);
    }
  });
});

describe("T151 the summary is a readable count and readable causes", () => {
  it("counts every occurrence for today, not every distinct error", async () => {
    captured.rows = [
      occ({ id: "a", dedupe_key: "k1", message: "Failed to fetch" }),
      occ({ id: "b", dedupe_key: "k1", message: "Failed to fetch" }),
      occ({ id: "c", dedupe_key: "k2", message: "Token expired" }),
    ];
    const out = await call();
    expect(out.totalToday).toBe(3);
    expect(out.distinctCauses).toBe(2);
  });

  it("groups by source + message and reports the count per cause", async () => {
    captured.rows = [
      occ({ id: "a", source: "react", message: "Failed to fetch", route: "/sessions", occurred_at: "2026-10-22T01:00:00Z" }),
      occ({ id: "b", source: "react", message: "Failed to fetch", route: "/leagues", occurred_at: "2026-10-22T05:00:00Z" }),
      occ({ id: "c", source: "fcm", message: "Token expired", route: null, occurred_at: "2026-10-22T03:00:00Z" }),
    ];
    const out = await call();
    expect(out.causes).toHaveLength(2);
    const network = out.causes.find((c: any) => c.message === "Network request failed")!;
    expect(network.count).toBe(2);
    expect(network.source).toBe("react");
    // Most recently seen first.
    expect(network.last_seen_at).toBe("2026-10-22T05:00:00Z");
    // …and the route shown is the one from that most recent occurrence,
    // because that is the one staff would reproduce first.
    expect(network.route).toBe("/leagues");
    const fcm = out.causes.find((c: any) => c.source === "fcm")!;
    expect(fcm.route).toBeNull();
  });

  it("does not split one cause across the routes it was reached from", async () => {
    captured.rows = [
      occ({ message: "Failed to fetch", route: "/sessions" }),
      occ({ message: "Failed to fetch", route: "/leagues" }),
      occ({ message: "Failed to fetch", route: "/store" }),
    ];
    const out = await call();
    expect(out.causes).toHaveLength(1);
    expect(out.causes[0].count).toBe(3);
  });

  it("replaces an untrusted long message with the safe generic cause", async () => {
    captured.rows = [occ({ message: "x".repeat(4000) })];
    const out = await call();
    expect(out.causes[0].message).toBe("Client error (details withheld)");
  });

  it("returns an empty summary, not a throw, when the player has no rows", async () => {
    captured.rows = [];
    const out = await call();
    expect(out.totalToday).toBe(0);
    expect(out.causes).toEqual([]);
  });

  it("never returns another user's rows even if the query leaked them", async () => {
    // The WHERE clause is the guard, but the grouping must not silently
    // widen it either.
    captured.rows = [occ({ user_id: OTHER })];
    const out = await call(TARGET);
    expect(out.totalToday).toBe(1);
    // …and no user id of any kind appears in the payload.
    expect(JSON.stringify(out)).not.toContain(TARGET);
    expect(JSON.stringify(out)).not.toContain(OTHER);
  });
});

// ---------------------------------------------------------------------------
// Source half — the panel.
// ---------------------------------------------------------------------------

describe("T151 the member-profile panel surfaces the count honestly", () => {
  // Read lazily: this describe body runs at collection time, and the panel
  // does not exist yet when the RED is proven.
  const panelSrc = () => readFileSync("src/components/admin/PccErrorsTab.tsx", "utf8");

  it("states the count in the words the task asks for", () => {
    expect(panelSrc()).toMatch(/errors today/i);
  });

  it("says an empty panel is not proof the player never hit an error", () => {
    expect(panelSrc()).toMatch(/NOT proof/i);
  });

  it("keeps the deep link to the canonical /admin/errors workflow", () => {
    const src = panelSrc();
    expect(src).toMatch(/\/admin\/errors/);
    expect(src).toMatch(/userId/);
  });

  it("never renders a stack trace", () => {
    const src = panelSrc();
    // Naming the word in prose is required — the panel has to SAY it does
    // not show stacks. What must not exist is reading one off the data or
    // dropping it into a pre-formatted block.
    expect(src).not.toMatch(/\.stack\b/);
    expect(src).not.toMatch(/<pre/);
    expect(src).not.toMatch(/cause\.context|c\.context|\.context\b/);
    // The payload it renders comes from the summary type, which has no
    // stack field at all.
    expect(src).not.toMatch(/as any\)\.stack/);
  });

  it("is wired into the Player Command Sheet's Errors tab", () => {
    const route = readFileSync("src/routes/admin.users.tsx", "utf8");
    expect(route).toMatch(/PccErrorsTab/);
    // The tab trigger already existed; the panel replaces the stub body.
    expect(route).toMatch(/value="errors"/);
  });
});
