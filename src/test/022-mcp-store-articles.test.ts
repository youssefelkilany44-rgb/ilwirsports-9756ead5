import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wrapTool } from "@/lib/mcp/_telemetry";
import * as adminModule from "@/lib/mcp/tools/_admin";
import storeCreateArticle from "@/lib/mcp/tools/store-create-article";
import storeDeleteArticle from "@/lib/mcp/tools/store-delete-article";
import storeSetArticleStatus from "@/lib/mcp/tools/store-set-article-status";

const state = vi.hoisted(() => ({
  readinessScore: 82,
  readinessVerdict: "ok" as "ok" | "warn" | "block",
  buildReadinessReport: vi.fn(),
  auditRows: [] as Array<Record<string, unknown>>,
  telemetryRows: [] as Array<Record<string, unknown>>,
  articles: new Map<string, Record<string, unknown>>(),
  dbReadError: null as null | { code?: string; message: string },
  dbWriteError: null as null | { code?: string; message: string },
  staffRole: "store_manager" as string | null,
  usedNonces: new Set<string>(),
}));

vi.mock("@/lib/admin-articles.functions", () => ({
  buildReadinessReport: (...args: unknown[]) => state.buildReadinessReport(...args),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn((table: string) => ({
      insert: vi.fn(async (row: Record<string, unknown>) => {
        if (table === "mcp_tool_calls") {
          state.telemetryRows.push(row);
        }
        return { data: null, error: null };
      }),
    })),
  })),
}));

const ARTICLE_ID = "00000000-0000-4000-8000-0000000000a1";

function makeCtx(authenticated = true, userId = "staff-user-1"): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getToken: () => (authenticated ? "staff-token" : ""),
    getUserId: () => (authenticated ? userId : null),
  } as unknown as ToolContext;
}

function installMocks() {
  vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({
    rpc: vi.fn(async (_fn: string, params: { _role: string }) => ({
      data: state.staffRole !== null && params._role === state.staffRole,
      error: null,
    })),
  } as never);

  const mockDb = {
    from: (table: string) => {
      if (table === "articles") {
        let filterCol = "";
        let filterVal = "";
        let pendingPatch: Record<string, unknown> | null = null;
        const chain: Record<string, unknown> = {
          select: () => chain,
          neq: () => chain,
          in: () => chain,
          gte: () => chain,
          lt: () => chain,
          limit: () => chain,
          order: () => chain,
          // The drip slot query is the only chain awaited without .maybeSingle().
          then: (res: any, rej: any) => Promise.resolve({ data: [], error: null }).then(res, rej),
          eq: (col: string, val: string) => {
            filterCol = col;
            filterVal = val;
            if (pendingPatch) {
              return {
                select: () => ({
                  single: async () => {
                    if (state.dbWriteError) {
                      return { data: null, error: state.dbWriteError };
                    }
                    const existing = state.articles.get(filterVal) ?? { id: filterVal };
                    const updated = { ...existing, ...pendingPatch };
                    state.articles.set(String(updated.id), updated);
                    return { data: updated, error: null };
                  },
                }),
              };
            }
            return chain;
          },
          maybeSingle: async () => {
            if (state.dbReadError) {
              return { data: null, error: state.dbReadError };
            }
            if (filterCol === "id") {
              return { data: state.articles.get(filterVal) ?? null, error: null };
            }
            for (const row of state.articles.values()) {
              if (row[filterCol] === filterVal) return { data: row, error: null };
            }
            return { data: null, error: null };
          },
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                if (state.dbWriteError) {
                  return { data: null, error: state.dbWriteError };
                }
                const created = { id: ARTICLE_ID, ...payload };
                state.articles.set(ARTICLE_ID, created);
                return { data: created, error: null };
              },
            }),
          }),
          update: (patch: Record<string, unknown>) => {
            pendingPatch = patch;
            return chain;
          },
          delete: () => ({
            eq: async (_col: string, val: string) => {
              if (state.dbWriteError) return { error: state.dbWriteError };
              state.articles.delete(val);
              return { error: null };
            },
          }),
        };
        return chain;
      }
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
  };
  vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as never);
}

describe("Spec 022 T058 (FR-027): store article MCP tools", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    state.readinessScore = 82;
    state.readinessVerdict = "ok";
    state.staffRole = "store_manager";
    state.auditRows = [];
    state.telemetryRows = [];
    state.articles.clear();
    state.usedNonces = new Set();
    state.dbReadError = null;
    state.dbWriteError = null;
    state.buildReadinessReport.mockReset().mockImplementation(async () => ({
      score: state.readinessScore,
      verdict: state.readinessVerdict,
      valid: state.readinessVerdict !== "block",
      blockers:
        state.readinessVerdict === "block"
          ? [{ key: "body_length", label: "Body length", category: "content", reason: "Too short" }]
          : [],
    }));
    installMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("refuses player (non-staff) callers across create, delete, and status tools", async () => {
    state.staffRole = null;
    const playerCtx = makeCtx(true, "player-1");

    const createRes: any = await (storeCreateArticle as any).handler(
      {
        slug: "kl-futsal-guide",
        title: "KL Futsal Guide",
        body_md: "Real futsal guide content",
        reason: "Create new editorial guide for KL futsal",
      },
      playerCtx,
    );
    expect(createRes.isError).toBe(true);
    expect(createRes.structuredContent.error.code).toBe("forbidden");

    const deleteRes: any = await (storeDeleteArticle as any).handler(
      {
        id: ARTICLE_ID,
        reason: "Archive outdated draft article",
      },
      playerCtx,
    );
    expect(deleteRes.isError).toBe(true);
    expect(deleteRes.structuredContent.error.code).toBe("forbidden");

    const statusRes: any = await (storeSetArticleStatus as any).handler(
      {
        id: ARTICLE_ID,
        status: "published",
        reason: "Publish verified article",
      },
      playerCtx,
    );
    expect(statusRes.isError).toBe(true);
    expect(statusRes.structuredContent.error.code).toBe("forbidden");
    expect(state.auditRows).toHaveLength(0);
  });

  it("store_create_article previews first, refuses scheduling when readiness < 60, and persists + audits on confirm", async () => {
    const ctx = makeCtx(true, "staff-1");

    // 1. Refuse schedule_at when readiness < 60
    state.readinessScore = 45;
    state.readinessVerdict = "block";
    const blockedSchedule: any = await (storeCreateArticle as any).handler(
      {
        slug: "thin-article",
        title: "Thin Article",
        body_md: "Too short.",
        schedule_at: "2026-10-25T12:00:00.000Z",
        reason: "Attempt to schedule a thin draft",
      },
      ctx,
    );
    expect(blockedSchedule.isError).toBe(true);
    expect(blockedSchedule.structuredContent.error.code).toBe("readiness_below_threshold");
    expect(state.articles.size).toBe(0);

    // 2. Preview succeeds when readiness >= 60
    state.readinessScore = 84;
    state.readinessVerdict = "ok";
    const previewRes: any = await (storeCreateArticle as any).handler(
      {
        slug: "kl-futsal-guide",
        title: "KL Futsal Guide",
        body_md: "Comprehensive guide to KL futsal sessions and venues.",
        schedule_at: "2026-10-25T12:00:00.000Z",
        reason: "Schedule verified KL futsal guide for next slot",
      },
      ctx,
    );
    expect(previewRes.isError).toBeFalsy();
    const preview = previewRes.structuredContent.article_create_preview;
    expect(preview.mode).toBe("preview");
    expect(preview.confirm_token).toBeTruthy();
    expect(state.articles.size).toBe(0);

    // 3. Confirm writes article and audit row
    const wrappedCreate = wrapTool(storeCreateArticle as any);
    const confirmRes: any = await wrappedCreate.handler(
      {
        slug: "kl-futsal-guide",
        title: "KL Futsal Guide",
        body_md: "Comprehensive guide to KL futsal sessions and venues.",
        schedule_at: "2026-10-25T12:00:00.000Z",
        reason: "Schedule verified KL futsal guide for next slot",
        confirm_token: preview.confirm_token,
      },
      ctx,
    );
    expect(confirmRes.isError).toBeFalsy();
    expect(confirmRes.structuredContent.article.article.status).toBe("scheduled");
    expect(confirmRes.structuredContent.article.article.published_at).toBe("2026-10-25T12:00:00.000Z");
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]).toMatchObject({
      actor: "staff-1",
      action: "mcp.store_create_article",
      entity: "articles",
    });
  });

  it("binds the owner-selected author and artwork to the exact create preview", async () => {
    const input={slug:"owner-author",title:"Owner author",body_md:"A source-backed article.",reason:"Owner-approved article creation"};
    const ctx=makeCtx(true,"staff-1");
    const preview:any=await (storeCreateArticle as any).handler(input,ctx);
    const p=preview.structuredContent.article_create_preview;
    expect(p.draft.author_name).toBe("Yusuf Hatem");
    const changed:any=await (storeCreateArticle as any).handler({...input,author_name:"Other author",confirm_token:p.confirm_token},ctx);
    expect(changed.isError).toBe(true);
    expect(state.articles.size).toBe(0);
    const changedImage:any=await (storeCreateArticle as any).handler({...input,hero_url:"/store/different.png",confirm_token:p.confirm_token},ctx);
    expect(changedImage.isError).toBe(true);
    expect(state.articles.size).toBe(0);
    const applied:any=await (storeCreateArticle as any).handler({...input,confirm_token:p.confirm_token},ctx);
    expect(applied.isError).toBeFalsy();
    expect([...state.articles.values()][0]).toMatchObject({author_name:"Yusuf Hatem"});
  });

  it("store_create_article refuses a token minted for another staff member, then refuses a replay", async () => {
    const input = {
      slug: "kl-padel-guide",
      title: "KL Padel Guide",
      body_md: "Comprehensive guide to KL padel courts and sessions.",
      reason: "Create verified KL padel guide draft",
    };
    const previewRes: any = await (storeCreateArticle as any).handler(input, makeCtx(true, "staff-1"));
    const token = previewRes.structuredContent.article_create_preview.confirm_token;

    const otherActor: any = await (storeCreateArticle as any).handler(
      { ...input, confirm_token: token },
      makeCtx(true, "staff-2"),
    );
    expect(otherActor.isError).toBe(true);
    expect(otherActor.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(state.articles.size).toBe(0);
    expect(state.auditRows).toHaveLength(0);

    const first: any = await (storeCreateArticle as any).handler(
      { ...input, confirm_token: token },
      makeCtx(true, "staff-1"),
    );
    expect(first.isError).toBeFalsy();
    expect(state.auditRows).toHaveLength(1);

    const replay: any = await (storeCreateArticle as any).handler(
      { ...input, confirm_token: token },
      makeCtx(true, "staff-1"),
    );
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(state.auditRows).toHaveLength(1);
  });

  it("store_delete_article requires preview -> confirm_token and writes an audit row", async () => {
    state.articles.set(ARTICLE_ID, {
      id: ARTICLE_ID,
      slug: "old-guide",
      title: "Old Guide",
      status: "published",
      published_at: "2026-10-01T00:00:00.000Z",
      product_id: null,
    });
    const ctx = makeCtx(true, "staff-1");

    const previewRes: any = await (storeDeleteArticle as any).handler(
      {
        id: ARTICLE_ID,
        reason: "Archive superseded seasonal guide",
      },
      ctx,
    );
    expect(previewRes.isError).toBeFalsy();
    const token = previewRes.structuredContent.article_delete_preview.confirm_token;
    expect(token).toBeTruthy();
    expect(state.articles.get(ARTICLE_ID)?.status).toBe("published");

    const confirmRes: any = await (storeDeleteArticle as any).handler(
      {
        id: ARTICLE_ID,
        reason: "Archive superseded seasonal guide",
        confirm_token: token,
      },
      ctx,
    );
    expect(confirmRes.isError).toBeFalsy();
    expect(confirmRes.structuredContent.article_delete.status).toBe("archived");
    expect(state.articles.get(ARTICLE_ID)?.status).toBe("archived");
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]).toMatchObject({
      actor: "staff-1",
      action: "mcp.store_delete_article",
      entity: "articles",
    });
  });

  // Phase C security re-review: the old article token was not single-use, so after a
  // restore the SAME preview token archived the article again. It must be spent once.
  it("store_delete_article refuses another staff member's token and a replay after a restore", async () => {
    const published = {
      id: ARTICLE_ID,
      slug: "old-guide",
      title: "Old Guide",
      status: "published",
      published_at: "2026-10-01T00:00:00.000Z",
      product_id: null,
    };
    state.articles.set(ARTICLE_ID, { ...published });
    const input = { id: ARTICLE_ID, reason: "Archive superseded seasonal guide" };
    const previewRes: any = await (storeDeleteArticle as any).handler(input, makeCtx(true, "staff-1"));
    const token = previewRes.structuredContent.article_delete_preview.confirm_token;

    const otherActor: any = await (storeDeleteArticle as any).handler(
      { ...input, confirm_token: token },
      makeCtx(true, "staff-2"),
    );
    expect(otherActor.isError).toBe(true);
    expect(otherActor.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(state.articles.get(ARTICLE_ID)?.status).toBe("published");

    const first: any = await (storeDeleteArticle as any).handler({ ...input, confirm_token: token }, makeCtx(true, "staff-1"));
    expect(first.isError).toBeFalsy();
    expect(state.auditRows).toHaveLength(1);

    // Restored to the exact state the preview showed: same fingerprint, still refused.
    state.articles.set(ARTICLE_ID, { ...published });
    const replay: any = await (storeDeleteArticle as any).handler({ ...input, confirm_token: token }, makeCtx(true, "staff-1"));
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(state.articles.get(ARTICLE_ID)?.status).toBe("published");
    expect(state.auditRows).toHaveLength(1);
  });

  it("store_set_article_status gates published and scheduled transitions on readiness >= 60 and published_at", async () => {
    state.articles.set(ARTICLE_ID, {
      id: ARTICLE_ID,
      slug: "draft-guide",
      title: "Draft Guide",
      body_md: "Some content",
      status: "draft",
      published_at: null,
      metadata: {},
    });
    const ctx = makeCtx(true, "staff-1");

    // 1. Scheduled without published_at is refused with schedule_requires_published_at
    const noPubAt: any = await (storeSetArticleStatus as any).handler(
      {
        id: ARTICLE_ID,
        status: "scheduled",
        reason: "Schedule article for tomorrow",
      },
      ctx,
    );
    expect(noPubAt.isError).toBe(true);
    expect(noPubAt.structuredContent.error.code).toBe("schedule_requires_published_at");

    // 2. Published with readiness < 60 is refused with readiness_below_threshold
    state.readinessScore = 52;
    state.readinessVerdict = "block";
    const lowReadiness: any = await (storeSetArticleStatus as any).handler(
      {
        id: ARTICLE_ID,
        status: "published",
        reason: "Publish draft guide now",
      },
      ctx,
    );
    expect(lowReadiness.isError).toBe(true);
    expect(lowReadiness.structuredContent.error.code).toBe("readiness_below_threshold");

    // 3. Scheduled with published_at and readiness >= 60 succeeds after the preview token
    state.readinessScore = 76;
    state.readinessVerdict = "warn";
    const scheduleInput = {
      id: ARTICLE_ID,
      status: "scheduled" as const,
      published_at: "2026-10-26T12:00:00.000Z",
      reason: "Schedule ready guide for next drip slot",
    };
    const schedulePreview: any = await (storeSetArticleStatus as any).handler(scheduleInput, ctx);
    expect(schedulePreview.isError).toBeFalsy();
    expect(schedulePreview.structuredContent.article_status_preview.confirmation_required).toBe(true);
    const okSchedule: any = await (storeSetArticleStatus as any).handler(
      { ...scheduleInput, confirm_token: schedulePreview.structuredContent.article_status_preview.confirm_token },
      ctx,
    );
    expect(okSchedule.isError).toBeFalsy();
    expect(okSchedule.structuredContent.article.article.status).toBe("scheduled");
    expect(okSchedule.structuredContent.article.article.published_at).toBe("2026-10-26T12:00:00.000Z");
    expect(state.auditRows).toHaveLength(1);
  });

  it("sanitizes raw Postgres errors in store_set_article_status without leaking driver details", async () => {
    state.dbReadError = {
      code: "42501",
      message: "permission denied for relation articles; service_role_key=secret-value",
    };
    const ctx = makeCtx(true, "staff-1");

    const readFail: any = await (storeSetArticleStatus as any).handler(
      {
        id: ARTICLE_ID,
        status: "published",
        reason: "Publish verified article",
      },
      ctx,
    );
    expect(readFail.isError).toBe(true);
    expect(readFail.structuredContent.error.code).toBe("not_permitted");
    expect(JSON.stringify(readFail)).not.toMatch(/relation articles|secret-value|permission denied/i);

    state.dbReadError = null;
    state.articles.set(ARTICLE_ID, {
      id: ARTICLE_ID,
      slug: "ready-guide",
      title: "Ready Guide",
      body_md: "Full content",
      status: "draft",
      published_at: null,
    });
    state.dbWriteError = {
      code: "23505",
      message: "duplicate key value violates unique constraint articles_slug_key",
    };

    const writeFailPreview: any = await (storeSetArticleStatus as any).handler(
      {
        id: ARTICLE_ID,
        status: "published",
        reason: "Publish verified article",
      },
      ctx,
    );
    expect(writeFailPreview.isError).toBeFalsy();
    const writeFail: any = await (storeSetArticleStatus as any).handler(
      {
        id: ARTICLE_ID,
        status: "published",
        reason: "Publish verified article",
        confirm_token: writeFailPreview.structuredContent.article_status_preview.confirm_token,
      },
      ctx,
    );
    expect(writeFail.isError).toBe(true);
    expect(writeFail.structuredContent.error.code).toBe("conflict");
    expect(JSON.stringify(writeFail)).not.toMatch(/articles_slug_key|duplicate key value/i);
  });
});
