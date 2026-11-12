/**
 * 025 / S005 — an article publishes by drip, and only after a preview.
 *
 * Owner decision 2026-10-29: REFUSE a taken slot (do not silently queue), and require
 * a confirm token for BOTH `published` and `scheduled`. OWNER_DECISIONS §C D15 records
 * the interpretation: the `articles` table has no slot column, so a slot is the UTC
 * date of `published_at`, and the refusal fires only when the article is NEWLY taking
 * that date — an article already sitting on a date is never blocked by a sibling.
 */
import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminModule from "@/lib/mcp/tools/_admin";
import storeSetArticleStatus from "@/lib/mcp/tools/store-set-article-status";

const state = vi.hoisted(() => ({
  articles: [] as Array<Record<string, any>>,
  auditRows: [] as Array<Record<string, unknown>>,
  usedNonces: new Set<string>(),
  readinessScore: 82,
  buildReadinessReport: vi.fn(),
}));

vi.mock("@/lib/admin-articles.functions", () => ({
  buildReadinessReport: (...args: unknown[]) => state.buildReadinessReport(...args),
}));

const A = "00000000-0000-4000-8000-0000000000a1";
const B = "00000000-0000-4000-8000-0000000000b2";

function makeCtx(userId = "staff-1"): ToolContext {
  return {
    isAuthenticated: () => true,
    getToken: () => "t",
    getUserId: () => userId,
  } as unknown as ToolContext;
}

function articlesChain() {
  const filters: Array<(r: Record<string, any>) => boolean> = [];
  let limitN: number | null = null;
  let patch: Record<string, unknown> | null = null;
  const run = () => {
    const hit = state.articles.filter((r) => filters.every((f) => f(r)));
    if (patch) {
      for (const row of hit) Object.assign(row, patch);
      return { data: hit, error: null };
    }
    return { data: limitN != null ? hit.slice(0, limitN) : hit, error: null };
  };
  const chain: any = {
    select: () => chain,
    eq: (c: string, v: any) => (filters.push((r) => r[c] === v), chain),
    neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), chain),
    in: (c: string, v: any[]) => (filters.push((r) => v.includes(r[c])), chain),
    gte: (c: string, v: any) => (filters.push((r) => String(r[c] ?? "") >= String(v)), chain),
    lt: (c: string, v: any) => (filters.push((r) => String(r[c] ?? "") < String(v)), chain),
    order: () => chain,
    limit: (n: number) => ((limitN = n), chain),
    update: (p: Record<string, unknown>) => ((patch = p), chain),
    maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
    single: async () => ({ data: run().data?.[0] ?? null, error: null }),
    then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
  };
  return chain;
}

function installMocks() {
  vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({
    rpc: vi.fn(async (_fn: string, params: { _role: string }) => ({ data: params._role === "store_manager", error: null })),
  } as never);
  vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue({
    from: (table: string) => {
      if (table === "articles") return articlesChain();
      if (table === "store_audit_log") {
        return {
          insert: async (row: Record<string, unknown>) => {
            state.auditRows.push(row);
            return { error: null };
          },
        };
      }
      if (table === "mcp_confirm_token_uses") {
        return {
          insert: async (row: Record<string, unknown>) => {
            const nonce = String(row.nonce);
            if (state.usedNonces.has(nonce)) return { error: { code: "23505", message: "duplicate key" } };
            state.usedNonces.add(nonce);
            return { error: null };
          },
        };
      }
      return {};
    },
  } as never);
}

function seed() {
  state.articles = [
    {
      id: A,
      slug: "draft-guide",
      title: "Draft Guide",
      body_md: "Some content",
      hero_url: null,
      author_name: "ILWIR",
      faq: [],
      sport_slug: "futsal",
      country_code: "MY",
      city: "Kuala Lumpur",
      metadata: {},
      status: "draft",
      published_at: null,
    },
    {
      id: B,
      slug: "already-out",
      title: "Already Out",
      body_md: "Some content",
      hero_url: null,
      author_name: "ILWIR",
      faq: [],
      sport_slug: "futsal",
      country_code: "MY",
      city: "Kuala Lumpur",
      metadata: {},
      status: "published",
      published_at: "2026-10-26T08:00:00.000Z",
    },
  ];
}

async function call(input: Record<string, unknown>, userId = "staff-1") {
  return (storeSetArticleStatus as any).handler(input, makeCtx(userId)) as Promise<any>;
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
  state.auditRows = [];
  state.usedNonces = new Set();
  state.readinessScore = 82;
  state.buildReadinessReport.mockReset().mockImplementation(async () => ({
    score: state.readinessScore,
    verdict: "ok",
    valid: true,
    blockers: [],
  }));
  seed();
  installMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("S005 — article status needs a preview and respects the drip slot", () => {
  it("publishing without a token returns a preview and writes nothing", async () => {
    const res = await call({ id: A, status: "published", published_at: "2026-10-27T09:00:00.000Z" });
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent.article_status_preview.confirmation_required).toBe(true);
    expect(typeof res.structuredContent.article_status_preview.confirm_token).toBe("string");
    expect(state.articles[0].status).toBe("draft");
    expect(state.auditRows).toHaveLength(0);
  });

  it("publishes when the preview token is presented", async () => {
    const preview = await call({ id: A, status: "published", published_at: "2026-10-27T09:00:00.000Z" });
    const token = preview.structuredContent.article_status_preview.confirm_token;

    const done = await call({
      id: A,
      status: "published",
      published_at: "2026-10-27T09:00:00.000Z",
      confirm_token: token,
    });
    expect(done.isError).toBeFalsy();
    expect(done.structuredContent.article.article.status).toBe("published");
    expect(state.articles[0].status).toBe("published");
    expect(state.auditRows).toHaveLength(1);
  });

  it("allows a second article on a UTC date while capacity remains", async () => {
    const preview = await call({ id: A, status: "scheduled", published_at: "2026-10-26T21:00:00.000Z" });
    expect(preview.isError).toBeFalsy();
    const done = await call({ id: A, status: "scheduled", published_at: "2026-10-26T21:00:00.000Z",
      confirm_token: preview.structuredContent.article_status_preview.confirm_token });
    expect(done.isError).toBeFalsy();
    expect(state.articles[0].status).toBe("scheduled");
  });

  it("refuses the sixth article on a full UTC date, and writes nothing", async () => {
    // Five published articles, including B, occupy the requested day.
    for(let k=0; k<4; k++) state.articles.push({ ...state.articles[1], id: "daily-peer-"+k,
      slug: "daily-peer-"+k, published_at: "2026-10-26T0"+k+":00:00.000Z" });
    const res = await call({ id: A, status: "scheduled", published_at: "2026-10-26T21:00:00.000Z" });
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("slot_taken");
    expect(state.articles[0].status).toBe("draft");
    expect(state.auditRows).toHaveLength(0);
  });

  it("an article already on its date is not blocked by a sibling", async () => {
    // Legacy same-day pair: A is already published on 2026-10-26 and B is too.
    state.articles[0] = { ...state.articles[0], status: "published", published_at: "2026-10-26T06:00:00.000Z" };
    const preview = await call({ id: A, status: "published" });
    expect(preview.isError).toBeFalsy();
    const done = await call({
      id: A,
      status: "published",
      confirm_token: preview.structuredContent.article_status_preview.confirm_token,
    });
    expect(done.isError).toBeFalsy();
  });

  it("a token minted for one date cannot schedule a different date", async () => {
    const preview = await call({ id: A, status: "scheduled", published_at: "2026-10-27T09:00:00.000Z" });
    const token = preview.structuredContent.article_status_preview.confirm_token;
    const res = await call({
      id: A,
      status: "scheduled",
      published_at: "2026-10-28T09:00:00.000Z",
      confirm_token: token,
    });
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_token_stale");
    expect(state.articles[0].status).toBe("draft");
  });

  it("scheduling without published_at is still refused before any token work", async () => {
    const res = await call({ id: A, status: "scheduled" });
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("schedule_requires_published_at");
  });

  it("moving back to draft needs no token", async () => {
    state.articles[0] = { ...state.articles[0], status: "published", published_at: "2026-10-26T06:00:00.000Z" };
    const res = await call({ id: A, status: "draft" });
    expect(res.isError).toBeFalsy();
    expect(state.articles[0].status).toBe("draft");
  });

  it("a token cannot be spent twice", async () => {
    const preview = await call({ id: A, status: "published", published_at: "2026-10-27T09:00:00.000Z" });
    const token = preview.structuredContent.article_status_preview.confirm_token;
    await call({ id: A, status: "published", published_at: "2026-10-27T09:00:00.000Z", confirm_token: token });
    const again = await call({
      id: A,
      status: "published",
      published_at: "2026-10-27T09:00:00.000Z",
      confirm_token: token,
    });
    expect(again.isError).toBe(true);
    expect(again.structuredContent.error.code).toBe("confirm_token_used");
  });
});
