/**
 * Spec 019 T208 (FR-019-12) — MCP article tools.
 *
 * Pins the five staff-only article tools: registration, staff guard, the
 * metadata.auto=false edit lock, published_at stamping and the publish-effects
 * retry path. The registry count is pinned at 107.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import * as adminModule from "@/lib/mcp/tools/_admin";
import { onProductPublished } from "@/lib/store/publish-effects.server";
import storeListArticles from "@/lib/mcp/tools/store-list-articles";
import storeGetArticle from "@/lib/mcp/tools/store-get-article";
import storeUpdateArticle from "@/lib/mcp/tools/store-update-article";
import storeSetArticleStatus from "@/lib/mcp/tools/store-set-article-status";
import storeRerunPublishEffects from "@/lib/mcp/tools/store-rerun-publish-effects";

vi.mock("@/lib/store/publish-effects.server", () => ({
  onProductPublished: vi.fn(async () => ({ ok: true, failed: [], steps: { article: { id: "a1" } } })),
  onProductUnpublished: vi.fn(async () => ({ ok: true, failed: [], steps: {} })),
}));

const ARTICLE_ID = "00000000-0000-0000-0000-0000000000aa";

const articleToolFiles = [
  "store-list-articles",
  "store-get-article",
  "store-update-article",
  "store-set-article-status",
  "store-rerun-publish-effects",
];

const ALL_TOOLS: Array<{ name: string; tool: any }> = [
  { name: "store_list_articles", tool: storeListArticles },
  { name: "store_get_article", tool: storeGetArticle },
  { name: "store_update_article", tool: storeUpdateArticle },
  { name: "store_set_article_status", tool: storeSetArticleStatus },
  { name: "store_rerun_publish_effects", tool: storeRerunPublishEffects },
];

const anonCtx = {
  isAuthenticated: () => false,
  getToken: () => "",
  getUserId: () => null,
} as any;

const staffCtx = {
  isAuthenticated: () => true,
  getToken: () => "staff-token",
  getUserId: () => "staff-1",
} as any;

function mockStaffRole() {
  const rpcMock = vi.fn().mockImplementation((_fn: string, params: { _role: string }) => {
    return Promise.resolve({ data: params._role === "store_manager", error: null });
  });
  vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({ rpc: rpcMock } as any);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.mocked(onProductPublished).mockClear();
});

describe("Spec 019 T208: article MCP tools", () => {
  it("all five tools are defined and registered in index.ts", () => {
    const src = readFileSync("src/lib/mcp/index.ts", "utf8");
    for (const f of articleToolFiles) {
      expect(src).toContain(`./tools/${f}`);
    }
    for (const { name } of ALL_TOOLS) {
      expect(typeof name).toBe("string");
    }
    // Each registered tool exposes the expected public name.
    const names = ALL_TOOLS.map((t) => t.tool.name);
    expect(names).toEqual([
      "store_list_articles",
      "store_get_article",
      "store_update_article",
      "store_set_article_status",
      "store_rerun_publish_effects",
    ]);
    // The guidance string names each tool so assistants can route to them.
    for (const name of names) {
      expect(src, `guidance mentions ${name}`).toContain(name);
    }
  });

  it("the registry is pinned at 150 tools", () => {
    const files = readdirSync("src/lib/mcp/tools").filter(
      (f) => !f.startsWith("_") && f.endsWith(".ts"),
    );
    expect(files.length).toBe(150);
    const src = readFileSync("src/lib/mcp/index.ts", "utf8");
    const imports = [...src.matchAll(/from "\.\/tools\/([^"]+)"/g)].map((m) => m[1]);
    expect(imports).toHaveLength(150);
  });

  it("every tool refuses a non-staff caller", async () => {
    for (const { tool } of ALL_TOOLS) {
      const res: any = await tool.handler({}, anonCtx);
      expect(res.isError, tool.name).toBe(true);
      expect(res.structuredContent.error.code, tool.name).toBe("unauthenticated");
    }
  });

  it("store_update_article sets metadata.auto=false and bumps updated_at", async () => {
    mockStaffRole();
    let updatedPatch: any;
    const mockDb = {
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: ARTICLE_ID, slug: "jersey", metadata: { auto: true, seo_locked: [] } },
                  error: null,
                }),
              }),
            }),
            update: (patch: any) => {
              updatedPatch = patch;
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({
                      data: { id: ARTICLE_ID, metadata: patch.metadata, updated_at: patch.updated_at },
                      error: null,
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "store_audit_log") return { insert: async () => ({ error: null }) };
        return {};
      },
    };
    vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as any);

    const res: any = await (storeUpdateArticle as any).handler(
      { id: ARTICLE_ID, title: "Hand-edited title" },
      staffCtx,
    );

    expect(res.isError).toBeFalsy();
    expect(updatedPatch.metadata.auto).toBe(false);
    expect(typeof updatedPatch.updated_at).toBe("string");
  });

  it("store_set_article_status stamps published_at when publishing a never-published article", async () => {
    mockStaffRole();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    let updatedPatch: any;
    const existing = { id: ARTICLE_ID, slug: "jersey", status: "draft", published_at: null };
    const slotChain: any = {
      neq: () => slotChain,
      in: () => slotChain,
      gte: () => slotChain,
      lt: () => slotChain,
      limit: () => slotChain,
      then: (res: any, rej: any) => Promise.resolve({ data: [], error: null }).then(res, rej),
    };
    const mockDb = {
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }),
              ...slotChain,
            }),
            update: (patch: any) => {
              updatedPatch = patch;
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({
                      data: { id: ARTICLE_ID, status: patch.status, published_at: patch.published_at },
                      error: null,
                    }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "store_audit_log") return { insert: async () => ({ error: null }) };
        if (table === "mcp_confirm_token_uses") return { insert: async () => ({ error: null }) };
        return {};
      },
    };
    vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as any);

    // 025 S005: publishing is two-step. The preview returns the token the confirm needs.
    const preview: any = await (storeSetArticleStatus as any).handler(
      { id: ARTICLE_ID, status: "published" },
      staffCtx,
    );
    expect(preview.isError).toBeFalsy();
    const res: any = await (storeSetArticleStatus as any).handler(
      { id: ARTICLE_ID, status: "published", confirm_token: preview.structuredContent.article_status_preview.confirm_token },
      staffCtx,
    );

    expect(res.isError).toBeFalsy();
    expect(updatedPatch.status).toBe("published");
    expect(typeof updatedPatch.published_at).toBe("string");
  });

  it("store_set_article_status leaves published_at alone when it is already set", async () => {
    mockStaffRole();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    let updatedPatch: any;
    const existing = { id: ARTICLE_ID, slug: "jersey", status: "draft", published_at: "2026-01-01T00:00:00Z" };
    const mockDb = {
      from: (table: string) => {
        if (table === "articles") {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: existing, error: null }) }),
            }),
            update: (patch: any) => {
              updatedPatch = patch;
              return {
                eq: () => ({
                  select: () => ({
                    single: async () => ({ data: { id: ARTICLE_ID }, error: null }),
                  }),
                }),
              };
            },
          };
        }
        if (table === "store_audit_log") return { insert: async () => ({ error: null }) };
        if (table === "mcp_confirm_token_uses") return { insert: async () => ({ error: null }) };
        return {};
      },
    };
    vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as any);

    const preview: any = await (storeSetArticleStatus as any).handler(
      { id: ARTICLE_ID, status: "published" },
      staffCtx,
    );
    expect(preview.isError).toBeFalsy();
    await (storeSetArticleStatus as any).handler(
      { id: ARTICLE_ID, status: "published", confirm_token: preview.structuredContent.article_status_preview.confirm_token },
      staffCtx,
    );
    expect(updatedPatch.published_at).toBeUndefined();
  });

  it("store_rerun_publish_effects calls onProductPublished with the actor", async () => {
    mockStaffRole();
    const mockDb = {
      from: (table: string) => {
        if (table === "products") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: ARTICLE_ID, title: "Jersey", slug: "jersey", status: "published", is_active: true },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "store_audit_log") return { insert: async () => ({ error: null }) };
        return {};
      },
    };
    vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as any);

    const res: any = await (storeRerunPublishEffects as any).handler(
      { product_id: ARTICLE_ID },
      staffCtx,
    );

    expect(res.isError).toBeFalsy();
    expect(onProductPublished).toHaveBeenCalledTimes(1);
    expect(onProductPublished).toHaveBeenCalledWith(ARTICLE_ID, { userId: "staff-1" });
  });
});
