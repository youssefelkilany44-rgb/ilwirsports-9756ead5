/**
 * Phase C W3b — article social server functions.
 *
 * The read path must work for a signed-out reader: a public read of visible
 * comments and the reaction count. Writes (react, comment) still need auth.
 * The comment body is bounded to the database's own 1000-character limit.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";

const h = vi.hoisted(() => ({
  request: null as Request | null,
  claims: {} as Record<string, { data: any; error: any }>,
  results: {} as Record<string, any>,
  calls: [] as Array<{ role: string; table: string; op: string; args?: unknown[] }>,
  clientAuthHeaders: [] as Array<string | undefined>,
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => h.request,
}));

vi.mock("@tanstack/react-start", () => {
  const makeChain = (mws: any[], validate?: (d: unknown) => unknown): any => ({
    middleware: (more: any[]) => makeChain([...mws, ...more], validate),
    inputValidator: (v: (d: unknown) => unknown) => makeChain(mws, v),
    handler: (fn: (args: any) => unknown) => async (args: { data: unknown }) => {
      const data = validate ? validate(args.data) : args.data;
      let context: Record<string, unknown> = {};
      for (const m of mws) {
        const out = await m.run({ next: (r: any) => r });
        context = { ...context, ...(out?.context ?? {}) };
      }
      return fn({ data, context });
    },
  });
  return {
    createServerFn: () => makeChain([]),
    createMiddleware: () => ({ server: (run: unknown) => ({ run }) }),
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/integrations/supabase/auth-middleware", () => ({
  // Signed-out reads must never reach this middleware.
  requireSupabaseAuth: {
    run: async () => {
      throw new Response("Unauthorized: No authorization header provided", { status: 401 });
    },
  },
}));

function query(role: string, table: string) {
  const b: any = {};
  let result: () => unknown = () => ({ data: null, error: null });
  for (const op of ["select", "eq", "in", "lte", "order", "limit", "maybeSingle"]) {
    b[op] = (...args: unknown[]) => {
      h.calls.push({ role, table, op, args });
      return b;
    };
  }
  b.then = (res: any, rej: any) => {
    const key = `${role}:${table}`;
    const r = h.results[key];
    result = () => (typeof r === "function" ? r() : r ?? { data: null, error: null });
    return Promise.resolve(result()).then(res, rej);
  };
  return b;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _key: string, opts?: any) => {
    const authz: string | undefined = opts?.global?.headers?.Authorization;
    h.clientAuthHeaders.push(authz);
    const role = authz ? "user" : "anon";
    return {
      auth: {
        getClaims: async (token: string) => h.claims[token] ?? { data: null, error: { message: "bad" } },
      },
      from: (table: string) => query(role, table),
      rpc: vi.fn(),
    };
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => query("admin", table),
  },
}));

const ARTICLE_ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  h.request = new Request("https://ilwirsports.app/blog/x", { method: "POST" });
  h.claims = {};
  h.results = {};
  // The article is live unless a test says otherwise.
  h.results["admin:articles"] = { data: { id: ARTICLE_ID }, error: null };
  h.calls = [];
  h.clientAuthHeaders = [];
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable-test";
});

describe("Phase C W3b — signed-out readers can read the article social state", () => {
  it("returns the count and visible comments without a token", async () => {
    h.results["admin:article_reactions"] = { count: 3, data: null, error: null };
    h.results["anon:article_comments"] = {
      data: [{ id: "c1", body: "Good read", created_at: "2026-10-01T00:00:00Z", user_id: "u9" }],
      error: null,
    };
    const { getArticleSocial } = await import("@/lib/article-social.functions");

    const out = await (getArticleSocial as any)({ data: { article_id: ARTICLE_ID } });

    expect(out.count).toBe(3);
    expect(out.reacted).toBe(false);
    expect(out.comments).toEqual([
      { id: "c1", body: "Good read", created_at: "2026-10-01T00:00:00Z", user_id: "u9" },
    ]);
  });

  it("reads comments through the anonymous publishable client, not the service role", async () => {
    h.results["admin:article_reactions"] = { count: 0, data: null, error: null };
    h.results["anon:article_comments"] = { data: [], error: null };
    const { getArticleSocial } = await import("@/lib/article-social.functions");

    await (getArticleSocial as any)({ data: { article_id: ARTICLE_ID } });

    const commentCalls = h.calls.filter((c) => c.table === "article_comments");
    expect(commentCalls.length).toBeGreaterThan(0);
    expect(commentCalls.every((c) => c.role === "anon")).toBe(true);
    expect(h.clientAuthHeaders.every((a) => a === undefined)).toBe(true);
  });

  it("selects user_id, not the non-existent author_id column", async () => {
    h.results["admin:article_reactions"] = { count: 0, data: null, error: null };
    h.results["anon:article_comments"] = { data: [], error: null };
    const { getArticleSocial } = await import("@/lib/article-social.functions");

    await (getArticleSocial as any)({ data: { article_id: ARTICLE_ID } });

    const selects = h.calls.filter((c) => c.table === "article_comments" && c.op === "select");
    expect(String(selects[0].args?.[0])).toContain("user_id");
    expect(String(selects[0].args?.[0])).not.toContain("author_id");
    const source = readFileSync(
      resolvePath(process.cwd(), "src/lib/article-social.functions.ts"),
      "utf8",
    );
    expect(source).not.toContain("author_id");
  });

  it("reports a read failure as an error instead of an empty thread", async () => {
    h.results["admin:article_reactions"] = { count: 0, data: null, error: null };
    h.results["anon:article_comments"] = { data: null, error: { message: "boom" } };
    const { getArticleSocial } = await import("@/lib/article-social.functions");

    await expect((getArticleSocial as any)({ data: { article_id: ARTICLE_ID } })).rejects.toThrow();
  });

  it("returns no count and no comments for an article that is not live", async () => {
    h.results["admin:articles"] = { data: null, error: null };
    h.results["admin:article_reactions"] = { count: 7, data: null, error: null };
    h.results["anon:article_comments"] = {
      data: [{ id: "c1", body: "Draft note", created_at: "2026-10-01T00:00:00Z", user_id: "u9" }],
      error: null,
    };
    const { getArticleSocial } = await import("@/lib/article-social.functions");

    const out = await (getArticleSocial as any)({ data: { article_id: ARTICLE_ID } });

    expect(out).toEqual({ count: 0, reacted: false, comments: [] });
    expect(h.calls.some((c) => c.table === "article_reactions")).toBe(false);
    const statusFilter = h.calls.find((c) => c.table === "articles" && c.op === "in");
    expect(statusFilter?.args).toEqual(["status", ["published", "scheduled"]]);
  });

  it("a valid token marks the viewer's own reaction", async () => {
    h.claims["tok-1"] = { data: { claims: { sub: "user-1" } }, error: null };
    h.request = new Request("https://ilwirsports.app/blog/x", {
      method: "POST",
      headers: { authorization: "Bearer tok-1" },
    });
    h.results["admin:article_reactions"] = { count: 2, data: null, error: null };
    h.results["user:article_reactions"] = { data: { user_id: "user-1" }, error: null };
    h.results["anon:article_comments"] = { data: [], error: null };
    const { getArticleSocial } = await import("@/lib/article-social.functions");

    const out = await (getArticleSocial as any)({ data: { article_id: ARTICLE_ID } });

    expect(out.reacted).toBe(true);
    expect(out.count).toBe(2);
  });
});

describe("Phase C W3b — comment body bound matches the database (1000)", () => {
  it("accepts a 1000-character comment", async () => {
    const { articleCommentInput } = await import("@/lib/article-social.functions");
    const r = articleCommentInput.safeParse({ article_id: ARTICLE_ID, body: "a".repeat(1000) });
    expect(r.success).toBe(true);
  });

  it("refuses a 1001-character comment (negative control)", async () => {
    const { articleCommentInput } = await import("@/lib/article-social.functions");
    const r = articleCommentInput.safeParse({ article_id: ARTICLE_ID, body: "a".repeat(1001) });
    expect(r.success).toBe(false);
  });

  it("the old 2000 bound is gone from the server source", () => {
    const source = readFileSync(
      resolvePath(process.cwd(), "src/lib/article-social.functions.ts"),
      "utf8",
    );
    expect(source).not.toMatch(/max\(2000\)/);
    expect(source).toMatch(/max\(ARTICLE_COMMENT_MAX_LENGTH\)/);
  });
});

describe("Phase C W3b — writes still need auth", () => {
  it("submitting a comment while signed out is refused by the auth middleware", async () => {
    const { submitArticleComment } = await import("@/lib/article-social.functions");
    await expect(
      (submitArticleComment as any)({ data: { article_id: ARTICLE_ID, body: "hi" } }),
    ).rejects.toBeTruthy();
  });
});
