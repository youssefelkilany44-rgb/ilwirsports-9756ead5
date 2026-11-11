import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MYT_NOW = Date.parse("2026-11-11T02:00:00.000Z");
const fixture = vi.hoisted(() => ({
  isAdmin: true,
  calls: [] as string[],
  fail: new Set<string>(),
  published: 2,
  rows: [
    { kind: "product", status: "completed", claimed_at: "2026-11-11T01:00:00.000Z" },
    { kind: "hero", status: "failed", claimed_at: "2026-11-11T00:00:00.000Z" },
    { kind: "product", status: "skipped", claimed_at: "2026-11-10T22:00:00.000Z" },
  ],
  snapshot: { captured_for: "2026-11-10", clicks: 12, impressions: 170, source: "google" },
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      handler: (fn: (...args: unknown[]) => unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/require-admin.server", () => ({
  assertAdmin: async () => {
    fixture.calls.push("role-check");
    if (!fixture.isAdmin) throw new Error("admin access required");
  },
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const client = {
    from(name: string) {
      fixture.calls.push("from:" + name);
      const state = { table: name, head: false };
      const q = {
        select(_field: string, options?: { count?: string; head?: boolean }) {
          state.head = options?.head === true;
          return q;
        },
        eq() {
          return q;
        },
        gte() {
          return q;
        },
        lt() {
          return q;
        },
        order() {
          return q;
        },
        limit() {
          return q;
        },
        maybeSingle() {
          return q;
        },
        then(resolve: (result: unknown) => unknown, reject: (reason: unknown) => unknown) {
          const error = fixture.fail.has(state.table) ? { message: "unavailable" } : null;
          return Promise.resolve({
            data:
              state.table === "article_agent_runs"
                ? fixture.rows
                : state.table === "gsc_snapshots"
                  ? fixture.snapshot
                  : null,
            count: state.table === "articles" ? fixture.published : null,
            error,
          }).then(resolve, reject);
        },
      };
      return q;
    },
  };
  return { supabaseAdmin: client };
});

async function pulse() {
  const { getHomeArticleAgentPulse } = await import("@/lib/article-agent-home-pulse.functions");
  return (
    getHomeArticleAgentPulse as unknown as (input: unknown) => Promise<{
      dayMYT: string;
      published: { ok: boolean; value?: number };
      runs: {
        ok: boolean;
        value?: { total: number; completed: number; failed: number; skipped: number };
      };
      gsc: { ok: boolean; value?: { capturedFor: string; clicks: number; impressions: number } };
      schedulerVerified: boolean;
    }>
  )({ context: { userId: "owner" } });
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(MYT_NOW);
  fixture.calls = [];
  fixture.fail = new Set();
  fixture.isAdmin = true;
  fixture.published = 2;
});

describe("Spec036 A52 Article Agent daily home receipt", () => {
  it("uses a Malaysia calendar day, not a moving 24-hour window", async () => {
    const { articlePulseDayWindow } = await import("@/lib/article-agent-home-pulse.functions");
    expect(articlePulseDayWindow(MYT_NOW)).toEqual({
      dateMYT: "2026-11-11",
      start: "2026-11-10T16:00:00.000Z",
      end: "2026-11-11T16:00:00.000Z",
    });
  });

  it("denies non-admin before touching a table", async () => {
    fixture.isAdmin = false;
    await expect(pulse()).rejects.toThrow(/admin access required/);
    expect(fixture.calls).toEqual(["role-check"]);
  });

  it("shows actual published-total and separate agent receipts, never inferred publications", async () => {
    const result = await pulse();
    expect(result.dayMYT).toBe("2026-11-11");
    expect(result.published).toEqual({ ok: true, value: 2 });
    expect(result.runs).toMatchObject({
      ok: true,
      value: { total: 3, truncated: false, completed: 1, failed: 1, skipped: 1 },
    });
    expect(result.schedulerVerified).toBe(false);
    expect(fixture.calls[0]).toBe("role-check");
    expect(fixture.calls.filter((c) => c.startsWith("from:"))).toEqual([
      "from:articles",
      "from:article_agent_runs",
      "from:gsc_snapshots",
    ]);
  });

  it("reports a real saved Search Console sample, with no index/ranking guarantee", async () => {
    const result = await pulse();
    expect(result.gsc).toEqual({
      ok: true,
      value: { capturedFor: "2026-11-10", clicks: 12, impressions: 170, source: "google" },
    });
    expect(JSON.stringify(result)).not.toMatch(/password|token|email|phone|user_id/);
  });

  it("isolates failed sections while preserving the others", async () => {
    fixture.fail.add("article_agent_runs");
    const result = await pulse();
    expect(result.runs).toEqual({ ok: false });
    expect(result.published).toEqual({ ok: true, value: 2 });
    expect(result.gsc.ok).toBe(true);
  });

  it("shows no confirmed publication count if that read fails", async () => {
    fixture.fail.add("articles");
    const result = await pulse();
    expect(result.published).toEqual({ ok: false });
    expect(result.runs.ok).toBe(true);
  });
});

afterEach(() => {
  vi.useRealTimers();
});
