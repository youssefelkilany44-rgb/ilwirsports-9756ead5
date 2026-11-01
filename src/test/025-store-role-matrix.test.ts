/**
 * 025 / S014 — who may use which store tool.
 *
 * Owner decision 2026-10-29: a `store_manager` may NOT import or retry an import,
 * MAY attach media to an existing product, and MAY read channel feed status
 * (OWNER_DECISIONS §C D14). Everything else in the store family stays as it was:
 * the import path can create products nobody priced, so it stays admin; day-to-day
 * store work is the store manager's.
 *
 * This file is the record. The source half pins every tool in the family; the
 * behavioural half proves the two guards that moved actually moved, and that the
 * ones that did not move still refuse.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const storeManager = vi.hoisted(() => ({ role: "store_manager" as string }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: async (_fn: string, params: { _role: string }) => ({
      data: params._role === storeManager.role,
      error: null,
    }),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  }),
}));

vi.mock("@/lib/store-feed.server", () => ({
  loadFeedItems: async () => ({ items: [{ id: "p1" }], skipped: [{ reason: "no_image" }] }),
}));

const TOOLS = path.join(process.cwd(), "src/lib/mcp/tools");

type Row = { file: string; guard: "store" | "admin"; tool: string };

const MATRIX: Row[] = [
  // Store manager + admin: day-to-day catalogue, articles, orders, marketing.
  { file: "store-attach-digital-asset.ts", tool: "store_attach_digital_asset", guard: "store" },
  { file: "store-create-article.ts", tool: "store_create_article", guard: "store" },
  { file: "store-create-digital-upload.ts", tool: "store_create_digital_upload", guard: "store" },
  { file: "store-create-product-draft.ts", tool: "store_create_product_draft", guard: "store" },
  { file: "store-create-product-from-json.ts", tool: "store_create_product_from_json", guard: "store" },
  { file: "store-delete-article.ts", tool: "store_delete_article", guard: "store" },
  { file: "store-delete-product.ts", tool: "store_delete_product", guard: "store" },
  { file: "store-get-article.ts", tool: "store_get_article", guard: "store" },
  { file: "store-list-articles.ts", tool: "store_list_articles", guard: "store" },
  { file: "store-manage-marketing.ts", tool: "store_manage_marketing", guard: "store" },
  { file: "store-manage-product-media.ts", tool: "store_manage_product_media", guard: "store" },
  { file: "store-manage-product-packages.ts", tool: "store_manage_product_packages", guard: "store" },
  { file: "store-manage-promo-code.ts", tool: "store_manage_promo_code", guard: "store" },
  { file: "store-publish-product-with-confirmation.ts", tool: "store_publish_product_with_confirmation", guard: "store" },
  { file: "store-rerun-publish-effects.ts", tool: "store_rerun_publish_effects", guard: "store" },
  { file: "store-set-article-status.ts", tool: "store_set_article_status", guard: "store" },
  { file: "store-set-product-active.ts", tool: "store_set_product_active", guard: "store" },
  { file: "store-set-variants.ts", tool: "store_set_variants", guard: "store" },
  { file: "store-update-article.ts", tool: "store_update_article", guard: "store" },
  { file: "store-update-live-product.ts", tool: "store_update_live_product", guard: "store" },
  { file: "store-update-product-draft.ts", tool: "store_update_product_draft", guard: "store" },
  // S014: these two moved from admin-only to the store manager.
  { file: "attach-product-media-with-confirmation.ts", tool: "attach_product_media_with_confirmation", guard: "store" },
  { file: "admin-get-channel-feed-status.ts", tool: "admin_get_channel_feed_status", guard: "store" },
  // S014: import, retry, import status, feed diff and JSON-LD stay admin-only.
  { file: "store-get-import-status.ts", tool: "store_get_import_status", guard: "admin" },
  { file: "store-import-marketplace-product.ts", tool: "store_import_marketplace_product", guard: "admin" },
  { file: "store-retry-import.ts", tool: "store_retry_import", guard: "admin" },
  { file: "import-product-url-as-draft.ts", tool: "import_product_url_as_draft", guard: "admin" },
  { file: "feed-preview-diff.ts", tool: "feed_preview_diff", guard: "admin" },
  { file: "validate-product-jsonld.ts", tool: "validate_product_jsonld", guard: "admin" },
];

function source(file: string): string {
  return readFileSync(path.join(TOOLS, file), "utf8");
}

const ctx = {
  isAuthenticated: () => true,
  getToken: () => "token",
  getUserId: () => "user-1",
} as never;

describe("S014 — the store role matrix", () => {
  it("pins the guard of every tool in the store family", () => {
    const wrong: string[] = [];
    for (const row of MATRIX) {
      const text = source(row.file);
      const usesStoreRoles = /requireStaff\(\s*ctx\s*,\s*STORE_ROLES\s*\)/.test(text);
      const usesAdmin = /requireAdmin\(\s*ctx\s*\)/.test(text);
      const ok = row.guard === "store" ? usesStoreRoles && !usesAdmin : usesAdmin && !usesStoreRoles;
      if (!ok) wrong.push(`${row.file} (${row.tool}) should be ${row.guard}`);
    }
    expect(wrong).toEqual([]);
  });

  it("every tool in the matrix is really named in its file", () => {
    for (const row of MATRIX) {
      expect(source(row.file), row.file).toContain(row.tool);
    }
  });

  it("a store manager gets past the attach-media guard", async () => {
    const tool = (await import("@/lib/mcp/tools/attach-product-media-with-confirmation")).default;
    const res: any = await (tool as any).handler(
      { product_id: "11111111-1111-4111-8111-111111111111", image_url: "https://x.test/a.jpg", rights: "owned" },
      ctx,
    );
    // The guard passed and the product read returned null — not "forbidden".
    expect(res.structuredContent?.error?.code ?? res.error?.code).toBe("not_found");
  });

  it("a store manager can read channel feed status", async () => {
    const tool = (await import("@/lib/mcp/tools/admin-get-channel-feed-status")).default;
    const res: any = await (tool as any).handler({}, ctx);
    expect(res.isError).toBeFalsy();
    expect(res.structuredContent.feed_status.counts).toEqual({ included: 1, skipped: 1 });
  });

  it("a store manager still cannot read, import, or retry an import", async () => {
    const statusTool = (await import("@/lib/mcp/tools/store-get-import-status")).default;
    const importTool = (await import("@/lib/mcp/tools/store-import-marketplace-product")).default;
    const retryTool = (await import("@/lib/mcp/tools/store-retry-import")).default;
    const a: any = await (statusTool as any).handler(
      { request_id: "00000000-0000-0000-0000-000000000001" },
      ctx,
    );
    const b: any = await (importTool as any).handler({ url: "https://x.test/p" }, ctx);
    const c: any = await (retryTool as any).handler({ request_id: "r1" }, ctx);
    expect(a.structuredContent.error.code).toBe("forbidden");
    expect(b.structuredContent.error.code).toBe("forbidden");
    expect(c.structuredContent.error.code).toBe("forbidden");
  });
});
