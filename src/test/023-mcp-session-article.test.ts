import { beforeEach, describe, expect, it, vi } from "vitest";

// Spec 023 T26b: session article status in the MCP surface.
// One fake Supabase client backs every tool so the access rules are exercised end to end.
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Array<Record<string, any>>>,
  staffRoles: [] as string[],
  articleSessionIdMissing: false,
  usedNonces: new Set<string>(),
  createSessionCore: vi.fn(),
}));

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (tool: unknown) => tool }));

vi.mock("@/lib/session-reviews.nudges.server", () => ({
  requestSessionReviewNudgesForHost: vi.fn(async () => ({
    ok: true,
    notified: 0,
    capReached: false,
  })),
}));

vi.mock("@/lib/sessions.functions", () => ({
  createSessionCore: (...args: unknown[]) => db.createSessionCore(...args),
}));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...actual,
    supabaseForUser: () => fakeClient(),
    supabaseServiceRole: () => fakeClient(),
  };
});

function fakeFrom(table: string): any {
  const rowsOf = () => (db.tables[table] ??= []);
  const filters: Array<(row: Record<string, any>) => boolean> = [];
  let op: "select" | "update" = "select";
  let patch: Record<string, any> = {};
  let missingColumn: string | null = null;
  let head = false;
  let exactCount = false;
  const matched = () => rowsOf().filter((row) => filters.every((keep) => keep(row)));
  const failure = () =>
    missingColumn
      ? { code: "42703", message: `column ${table}.${missingColumn} does not exist` }
      : null;
  const query: any = {
    select: (_columns: string, options?: { head?: boolean; count?: string }) => {
      head = options?.head === true;
      exactCount = options?.count === "exact";
      return query;
    },
    order: () => query,
    limit: () => query,
    eq: (col: string, value: unknown) => {
      if (table === "articles" && col === "session_id" && db.articleSessionIdMissing)
        missingColumn = col;
      filters.push((row) => row[col] === value);
      return query;
    },
    in: (col: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[col]));
      return query;
    },
    update: (next: Record<string, any>) => {
      op = "update";
      patch = next;
      return query;
    },
    maybeSingle: async () => {
      const err = failure();
      if (err) return { data: null, error: err };
      return { data: matched()[0] ?? null, error: null };
    },
    single: async () => {
      if (op !== "update") return { data: matched()[0] ?? null, error: null };
      const rows = matched();
      rows.forEach((row) => Object.assign(row, patch));
      return rows[0]
        ? { data: rows[0], error: null }
        : { data: null, error: { message: "no rows" } };
    },
    insert: async (row: Record<string, any>) => {
      if (table === "mcp_confirm_token_uses") {
        if (db.usedNonces.has(row.nonce))
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        db.usedNonces.add(row.nonce);
      }
      rowsOf().push({ ...row });
      return { data: null, error: null };
    },
    then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => {
      const data = matched();
      const error = failure();
      return Promise.resolve({
        data: error !== null || head ? null : data,
        count: error === null && exactCount ? data.length : null,
        error,
      }).then(resolve, reject);
    },
  };
  return query;
}

function fakeClient() {
  return {
    from: (table: string) => fakeFrom(table),
    rpc: async (fn: string, params: { _role: string }) => ({
      data: fn === "has_role" && db.staffRoles.includes(params._role),
      error: null,
    }),
  };
}

import getSessionReviewLink from "@/lib/mcp/tools/get-session-review-link";
import hostRequestReviews from "@/lib/mcp/tools/host-request-reviews";
import hostCreateSession from "@/lib/mcp/tools/host-create-session";
import getSessionArticle from "@/lib/mcp/tools/get-session-article";
import adminRegenerateSessionArticle from "@/lib/mcp/tools/admin-regenerate-session-article";
import {
  articleStatusFromRow,
  getSessionArticleSummary,
} from "@/lib/session-article/lookup.server";

const SESSION = "11111111-1111-4111-8111-111111111023";
const CREATED = "22222222-2222-4222-8222-222222222023";
const ARTICLE = "33333333-3333-4333-8333-333333333023";
const HOST = "44444444-4444-4444-8444-444444444023";
const PLAYER = "55555555-5555-4555-8555-555555555023";
const STAFF = "66666666-6666-4666-8666-666666666023";
const STRANGER = "77777777-7777-4777-8777-777777777023";
const BLOG = "https://ilwirsports.app/blog/";

// Successful results are wrapped under one per-tool key (for example session_article_preview).
const body = (result: any) => Object.values(result.structuredContent)[0] as any;

function ctx(userId: string) {
  return {
    isAuthenticated: () => true,
    getUserId: () => userId,
    getToken: () => `${userId}-token`,
  } as any;
}

const anonCtx = { isAuthenticated: () => false, getUserId: () => null, getToken: () => "" } as any;

function articleRow(
  metadata: Record<string, unknown>,
  status = "published",
  slug = "saturday-futsal-story",
) {
  return {
    id: ARTICLE,
    session_id: SESSION,
    slug,
    title: "Saturday Futsal story",
    excerpt: "A short recap of the session.",
    status,
    metadata: { session_article: true, auto: true, ...metadata },
  };
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "session-article-test-" + "service-" + "key");
  db.tables = {
    sessions: [
      {
        id: SESSION,
        title: "Saturday Futsal",
        slug: "saturday-futsal",
        host_id: HOST,
        end_at: null,
        status: "completed",
      },
    ],
    session_participants: [
      {
        session_id: SESSION,
        user_id: PLAYER,
        status: "attended",
        attended_at: "2026-10-20T12:00:00Z",
      },
    ],
    articles: [articleRow({ ai_status: "ready", indexable: true, index_reason: "unique_history" })],
    sports: [{ id: "sport-futsal", slug: "futsal", name: "Futsal" }],
    store_audit_log: [],
    mcp_confirm_token_uses: [],
  };
  db.staffRoles = [];
  db.articleSessionIdMissing = false;
  db.usedNonces = new Set();
  db.createSessionCore
    .mockReset()
    .mockResolvedValue({ id: CREATED, slug: "friday-futsal-story", start_at: null, end_at: null });
});

describe("023 T26b session article status mapping", () => {
  it("maps a missing row to none", () => {
    expect(articleStatusFromRow(null)).toEqual({ article_status: "none" });
  });

  it("maps a draft (private session) to private_draft", () => {
    expect(
      articleStatusFromRow({ status: "draft", metadata: { ai_status: "skipped_private" } }),
    ).toEqual({
      article_status: "private_draft",
    });
  });

  it("maps a published article still being written to pending", () => {
    expect(
      articleStatusFromRow({
        status: "published",
        metadata: { session_article: true, ai_status: "pending" },
      }),
    ).toEqual({
      article_status: "pending",
    });
  });

  it("maps a published article with indexable=true to live_indexed", () => {
    expect(
      articleStatusFromRow({
        status: "published",
        metadata: { ai_status: "ready", indexable: true, index_reason: "unique_history" },
      }),
    ).toEqual({ article_status: "live_indexed" });
  });

  it("maps a published article that is not indexable to live_noindex with its reason", () => {
    expect(
      articleStatusFromRow({
        status: "published",
        metadata: {
          ai_status: "rejected_ungrounded",
          indexable: false,
          index_reason: "ungrounded_ai_copy",
        },
      }),
    ).toEqual({ article_status: "live_noindex", index_reason: "ungrounded_ai_copy" });
  });

  it("does not report pending once the index decision has been written", () => {
    expect(
      articleStatusFromRow({
        status: "published",
        metadata: { ai_status: "pending", indexable: false, index_reason: "thin" },
      }),
    ).toEqual({
      article_status: "live_noindex",
      index_reason: "thin",
    });
  });

  it("treats any other status (archived) as none", () => {
    expect(
      articleStatusFromRow({
        status: "archived",
        metadata: { ai_status: "skipped_missing_session" },
      }),
    ).toEqual({
      article_status: "none",
    });
  });

  it("returns the public blog URL for live articles and null for drafts", async () => {
    await expect(getSessionArticleSummary(fakeClient() as any, SESSION)).resolves.toEqual({
      article_url: `${BLOG}saturday-futsal-story`,
      article_status: "live_indexed",
    });

    db.tables.articles = [articleRow({ ai_status: "skipped_private" }, "draft")];
    await expect(getSessionArticleSummary(fakeClient() as any, SESSION)).resolves.toEqual({
      article_url: null,
      article_status: "private_draft",
    });
  });

  it("fails soft when the session_id column is not live yet", async () => {
    db.articleSessionIdMissing = true;
    const summary = await getSessionArticleSummary(fakeClient() as any, SESSION);
    expect(summary).toEqual({ article_url: null, article_status: "none" });
    expect(JSON.stringify(summary)).not.toMatch(/column|does not exist|42703/);
  });
});

describe("023 T26b review-link tools return the article URL and status", () => {
  it("get_session_review_link adds article_url and session_article_status and keeps the recap article_status", async () => {
    const result: any = await (getSessionReviewLink as any).handler(
      { session_id: SESSION },
      ctx(HOST),
    );

    expect(result.structuredContent).toMatchObject({
      review_url: "https://ilwirsports.app/session/saturday-futsal/review",
      article_url: `${BLOG}saturday-futsal-story`,
      session_article_status: "live_indexed",
      article_status: "not_yet",
      article_status_reason: "needs 3 public reviews, has 0",
    });
  });

  it("host_request_reviews adds article_url and session_article_status", async () => {
    const result: any = await (hostRequestReviews as any).handler(
      { session_id: SESSION },
      ctx(HOST),
    );

    expect(result.structuredContent).toMatchObject({
      ok: true,
      article_url: `${BLOG}saturday-futsal-story`,
      session_article_status: "live_indexed",
      article_status: "not_yet",
    });
  });
});

describe("023 T26b get_session_article access and shape", () => {
  it("lets the host read the status, URL, title, slug and excerpt", async () => {
    const result: any = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctx(HOST),
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      session_id: SESSION,
      article_status: "live_indexed",
      article_url: `${BLOG}saturday-futsal-story`,
      index_reason: null,
      title: "Saturday Futsal story",
      slug: "saturday-futsal-story",
      excerpt: "A short recap of the session.",
    });
  });

  it("lets an active participant read it", async () => {
    const result: any = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctx(PLAYER),
    );
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.article_status).toBe("live_indexed");
  });

  it("lets staff read it", async () => {
    db.staffRoles = ["admin"];
    const result: any = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctx(STAFF),
    );
    expect(result.isError).toBeFalsy();
  });

  it("refuses a stranger with a clear forbidden code and no article data", async () => {
    const result: any = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctx(STRANGER),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(JSON.stringify(result)).not.toContain("Saturday Futsal story");
  });

  it("refuses an unauthenticated caller", async () => {
    const result: any = await (getSessionArticle as any).handler({ session_id: SESSION }, anonCtx);
    expect(result.structuredContent.error.code).toBe("unauthenticated");
  });

  it("reports a private draft to the host without advertising its URL", async () => {
    db.tables.articles = [articleRow({ ai_status: "skipped_private" }, "draft")];
    const result: any = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctx(HOST),
    );
    expect(result.structuredContent).toMatchObject({
      article_status: "private_draft",
      article_url: null,
    });
  });

  it("reports unavailable without fabricating an absent article when the column is missing", async () => {
    db.articleSessionIdMissing = true;
    const result: any = await (getSessionArticle as any).handler(
      { session_id: SESSION },
      ctx(HOST),
    );
    expect(db.tables.articles).toHaveLength(1);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("article_read_unavailable");
    expect(result.structuredContent).not.toHaveProperty("article_status");
    expect(result.structuredContent).not.toHaveProperty("article_url");
    expect(JSON.stringify(result)).not.toContain("Saturday Futsal story");
    expect(JSON.stringify(result)).not.toMatch(/column|does not exist|42703/);
  });
});

describe("023 T26b admin_regenerate_session_article (staff, preview then confirm)", () => {
  const reason = "Rewrite the prose after the lineup fix";
  const handler = (adminRegenerateSessionArticle as any).handler;
  const article = () => db.tables.articles[0];

  it("refuses non-staff and writes nothing", async () => {
    const result = await handler({ session_id: SESSION, reason }, ctx(PLAYER));
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("forbidden");
    expect(article().metadata.ai_status).toBe("ready");
    expect(db.tables.store_audit_log).toHaveLength(0);
  });

  it("refuses a reason shorter than 8 characters", async () => {
    db.staffRoles = ["store_manager"];
    const result = await handler({ session_id: SESSION, reason: "short" }, ctx(STAFF));
    expect(result.structuredContent.error.code).toBe("invalid_input");
  });

  it("returns a preview with a confirm_token and does not write on the preview call", async () => {
    db.staffRoles = ["store_manager"];
    const result = await handler({ session_id: SESSION, reason }, ctx(STAFF));

    expect(result.isError).toBeFalsy();
    expect(body(result).mode).toBe("preview");
    expect(typeof body(result).confirm_token).toBe("string");
    expect(article().metadata.ai_status).toBe("ready");
  });

  it("refuses a wrong confirm_token and writes nothing", async () => {
    db.staffRoles = ["store_manager"];
    const result: any = await handler(
      { session_id: SESSION, reason, confirm_token: "v2.bogus.1.2.3.4" },
      ctx(STAFF),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(article().metadata.ai_status).toBe("ready");
    expect(db.tables.store_audit_log).toHaveLength(0);
  });

  it("refuses prose locked by staff edits (metadata.auto=false), even with a token", async () => {
    db.staffRoles = ["store_manager"];
    article().metadata = { ...article().metadata, auto: false };
    const preview = await handler({ session_id: SESSION, reason }, ctx(STAFF));

    expect(preview.isError).toBe(true);
    expect(preview.structuredContent.error.code).toBe("staff_locked_prose");
    expect(article().metadata.ai_status).toBe("ready");
  });

  it("resets to pending on confirm, keeps auto, writes one audit row, and refuses a replayed token", async () => {
    db.staffRoles = ["store_manager"];
    const preview = await handler({ session_id: SESSION, reason }, ctx(STAFF));
    const token = body(preview).confirm_token as string;

    const before = { ...article().metadata };
    const applied: any = await handler(
      { session_id: SESSION, reason, confirm_token: token },
      ctx(STAFF),
    );
    expect(applied.isError).toBeFalsy();
    expect(body(applied)).toMatchObject({ mode: "applied", ok: true, ai_status: "pending" });
    expect(article().metadata).toMatchObject({
      ai_status: "pending",
      auto: true,
      session_article: true,
    });
    expect(article().metadata).not.toHaveProperty("indexable");
    expect(article().metadata).not.toHaveProperty("index_reason");

    expect(db.tables.store_audit_log).toHaveLength(1);
    expect(db.tables.store_audit_log[0]).toMatchObject({
      actor: STAFF,
      action: "mcp.admin_regenerate_session_article",
      entity: "articles",
    });

    // Put the previewed state back so the replay is refused for reuse, not for staleness.
    article().metadata = before;
    const replay: any = await handler(
      { session_id: SESSION, reason, confirm_token: token },
      ctx(STAFF),
    );
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
  });
});

describe("023 T26b host_create_session returns article_url after create", () => {
  const handler = (hostCreateSession as any).handler;
  const answers = () => {
    const start = new Date(Date.now() + 3 * 86_400_000).toISOString();
    return {
      title: "Friday Futsal",
      sport: "Futsal",
      start_at: start,
      end_at: new Date(Date.parse(start) + 3_600_000).toISOString(),
      venue_name: "ILWIR QA Court",
      venue_address: "Kuala Lumpur",
      venue_confirmed: true,
      venue_type: "indoor" as const,
      lat: 3.139,
      lng: 101.6869,
      capacity: 12,
      host_plays: false,
      fee_mode: "free" as const,
      play_format: "5v5",
      game_template: "casual" as const,
      gender: "mixed" as const,
      min_skill: "any" as const,
      visibility: "public" as const,
    };
  };

  it("includes the article URL of the new session in the created result", async () => {
    db.tables.articles.push(
      articleRow(
        { ai_status: "ready", indexable: true, index_reason: "unique_history" },
        "published",
        "friday-futsal-story",
      ),
    );
    db.tables.articles[1].session_id = CREATED;

    const form = answers();
    const preview = await handler(form, ctx(HOST));
    const created: any = await handler(
      { ...form, confirm_token: body(preview).confirm_token },
      ctx(HOST),
    );

    expect(body(created).status).toBe("created");
    expect(body(created).article_url).toBe(`${BLOG}friday-futsal-story`);
  });

  it("returns article_url null when no article exists yet", async () => {
    const form = answers();
    const preview = await handler(form, ctx(HOST));
    const created: any = await handler(
      { ...form, confirm_token: body(preview).confirm_token },
      ctx(HOST),
    );

    expect(body(created).status).toBe("created");
    expect(body(created).article_url).toBeNull();
  });
});
