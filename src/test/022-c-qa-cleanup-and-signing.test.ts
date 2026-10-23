/**
 * 022 Phase C / M2 + M4 — admin_qa_data_cleanup hardening and the signing-key rule.
 *  - M2: no hardcoded signing-key fallback; a missing SUPABASE_SERVICE_ROLE_KEY refuses the tool.
 *  - M4: anchored QA name patterns; no 'internal' owner sweep; sessions skipped; per-table archive
 *    results with partial failures reported instead of aborting.
 */
import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminModule from "@/lib/mcp/tools/_admin";
import adminQaDataCleanup, {
  fingerprintQaBatch,
  matchesQaPattern,
} from "@/lib/mcp/tools/admin-qa-data-cleanup";
import { issueConfirmToken } from "@/lib/mcp/tools/_confirm-token";
import { issueConfirmationToken as issueArticleToken } from "@/lib/mcp/tools/store-create-article";

const state = vi.hoisted(() => ({
  usedNonces: new Set<string>(),
  updates: [] as Array<{ table: string; ids: string[] }>,
  auditRows: [] as Array<Record<string, unknown>>,
  failUpdateOn: null as string | null,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}));

function makeCtx(userId = "admin-1"): ToolContext {
  return {
    isAuthenticated: () => true,
    getToken: () => "admin-token",
    getUserId: () => userId,
  } as unknown as ToolContext;
}

function installMocks() {
  vi.spyOn(adminModule, "requireAdmin").mockImplementation(async (ctx) => ({
    ok: true,
    userId: ctx.getUserId() as string,
  }));
  const mockDb = {
    from: (table: string) => {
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
      const rows = state.tables[table] ?? [];
      const chain: Record<string, unknown> = {
        select: () => chain,
        in: (_col: string, vals: unknown[]) => {
          if (table === "account_classifications") {
            return Promise.resolve({
              data: rows.filter((r) => vals.includes(r.classification)),
              error: null,
            });
          }
          return chain;
        },
        limit: async () => ({ data: rows, error: null }),
        update: () => ({
          in: async (_col: string, ids: string[]) => {
            if (state.failUpdateOn === table) {
              return { error: { code: "XX000", message: "relation locked by another session" } };
            }
            state.updates.push({ table, ids });
            return { error: null };
          },
        }),
      };
      return chain;
    },
  };
  vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as never);
}

const REASON = "Dry-run scan for QA and probe artifacts";

describe("M4: anchored QA name patterns", () => {
  it.each(["[QA] Compression Tights", "qa-tights", "Probe SEO Article", "klklkk", "KLlll", "qa-club-subang"])(
    "matches %s",
    (value) => {
      expect(matchesQaPattern(value)).toBe(true);
    },
  );

  it.each(["Latest Jersey", "Contest Entry", "Fastest Sprint", "Testing Ground", "KLlll Cup", "ILWIR Pro Jersey", "Badminton in KL"])(
    "negative control: does not match %s",
    (value) => {
      expect(matchesQaPattern(value)).toBe(false);
    },
  );
});

describe("M2: no hardcoded signing-key fallback", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("qa cleanup refuses to issue a token when the service key is missing", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() =>
      issueConfirmToken({
        actorId: "admin-1",
        tool: "admin_qa_data_cleanup",
        target: "qa_cleanup_batch",
        fingerprint: fingerprintQaBatch({ products: [], articles: [], sessions: [], clubs: [], leagues: [], tournaments: [] } as never),
      }),
    ).toThrow(/service key not configured/);
  });

  it("article confirm refuses to issue a token when the service key is missing", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(() => issueArticleToken({ action: "store_create_article", actorId: "a", payload: {} })).toThrow(
      /service key not configured/,
    );
  });

  it("negative control: with a key present the token is issued", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    const token = issueArticleToken({ action: "store_create_article", actorId: "a", payload: {} });
    expect(token.split(".")).toHaveLength(4);
  });

  it("the qa handler returns confirm_unavailable instead of signing with a fallback key", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    state.tables = {};
    installMocks();
    const res: any = await (adminQaDataCleanup as any).handler({ reason: REASON }, makeCtx());
    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_unavailable");
    expect(res.structuredContent.error.message).not.toContain("ilwir-mcp");
    vi.restoreAllMocks();
  });
});

describe("M4: scan, skip and partial archive", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    state.usedNonces = new Set();
    state.updates = [];
    state.auditRows = [];
    state.failUpdateOn = null;
    state.tables = {
      account_classifications: [
        { user_id: "test-owner-uuid", classification: "test" },
        { user_id: "internal-owner-uuid", classification: "internal" },
      ],
      products: [
        { id: "prod-qa-1", title: "[QA] Compression Tights", slug: "qa-tights", status: "published", is_active: true, created_by: "real-user" },
        { id: "prod-real-1", title: "ILWIR Pro Jersey", slug: "ilwir-pro-jersey", status: "published", is_active: true, created_by: "real-user" },
        { id: "prod-latest-1", title: "Latest Jersey", slug: "latest-jersey", status: "published", is_active: true, created_by: "real-user" },
      ],
      articles: [{ id: "art-probe-1", title: "Probe SEO Article", slug: "probe-article", status: "draft" }],
      sessions: [{ id: "sess-owner-1", title: "Evening Futsal", slug: "evening-futsal", status: "scheduled", host_id: "test-owner-uuid" }],
      clubs: [{ id: "club-qa-1", name: "qa-club-subang", slug: "qa-club-subang", status: "active", is_active: true, owner_id: "real-user" }],
      leagues: [],
      tournaments: [{ id: "tourn-internal", name: "Cup", status: "upcoming", organizer_id: "internal-owner-uuid" }],
    };
    installMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("skips sessions entirely with the host-cancel reason and does not sweep the internal owner", async () => {
    const res: any = await (adminQaDataCleanup as any).handler({ reason: REASON }, makeCtx());
    const preview = res.structuredContent.qa_cleanup_preview;
    expect(preview.skipped_tables).toEqual({ sessions: "use host cancel flow" });
    expect(preview.batch.sessions).toEqual([]);
    expect(preview.batch.tournaments).toEqual([]);
    expect(preview.batch.products.map((r: any) => r.id)).toEqual(["prod-qa-1"]);
    expect(preview.batch.articles.map((r: any) => r.id)).toEqual(["art-probe-1"]);
    expect(preview.batch.clubs.map((r: any) => r.id)).toEqual(["club-qa-1"]);
  });

  it("reports a failing table without stopping the others", async () => {
    const preview: any = await (adminQaDataCleanup as any).handler({ reason: REASON }, makeCtx());
    const token = preview.structuredContent.qa_cleanup_preview.confirm_token;
    state.failUpdateOn = "products";

    const res: any = await (adminQaDataCleanup as any).handler(
      { reason: "Archive confirmed QA batch after review", confirm_token: token },
      makeCtx(),
    );
    const result = res.structuredContent.qa_cleanup_result;
    expect(result.mode).toBe("partial");
    expect(result.ok).toBe(false);
    expect(result.failed_tables).toEqual(["products"]);
    expect(result.results_by_table.products.status).toBe("failed");
    expect(result.results_by_table.articles).toMatchObject({ status: "archived", count: 1 });
    expect(result.results_by_table.clubs).toMatchObject({ status: "archived", count: 1 });
    expect(state.updates.map((u) => u.table).sort()).toEqual(["articles", "clubs"]);
    expect(state.auditRows).toHaveLength(1);
  });

  it("refuses a replayed confirm_token with confirm_token_used and archives nothing twice", async () => {
    const preview: any = await (adminQaDataCleanup as any).handler({ reason: REASON }, makeCtx());
    const token = preview.structuredContent.qa_cleanup_preview.confirm_token;
    const input = { reason: "Archive confirmed QA batch after review", confirm_token: token };

    const first: any = await (adminQaDataCleanup as any).handler(input, makeCtx());
    expect(first.structuredContent.qa_cleanup_result.mode).toBe("applied");
    const replay: any = await (adminQaDataCleanup as any).handler(input, makeCtx());

    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(state.updates.filter((u) => u.table === "products")).toHaveLength(1);
  });

  it("refuses a token minted for another admin (actor-bound)", async () => {
    const preview: any = await (adminQaDataCleanup as any).handler({ reason: REASON }, makeCtx("admin-1"));
    const token = preview.structuredContent.qa_cleanup_preview.confirm_token;

    const res: any = await (adminQaDataCleanup as any).handler(
      { reason: "Archive confirmed QA batch after review", confirm_token: token },
      makeCtx("admin-2"),
    );

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(state.updates).toHaveLength(0);
  });

  it("negative control: a clean apply reports mode applied and archives only the batch", async () => {
    const preview: any = await (adminQaDataCleanup as any).handler({ reason: REASON }, makeCtx());
    const token = preview.structuredContent.qa_cleanup_preview.confirm_token;
    const res: any = await (adminQaDataCleanup as any).handler(
      { reason: "Archive confirmed QA batch after review", confirm_token: token },
      makeCtx(),
    );
    const result = res.structuredContent.qa_cleanup_result;
    expect(result.mode).toBe("applied");
    expect(result.ok).toBe(true);
    expect(result.failed_tables).toEqual([]);
    expect(result.total_archived).toBe(3);
    expect(state.updates.find((u) => u.table === "products")?.ids).toEqual(["prod-qa-1"]);
  });
});
