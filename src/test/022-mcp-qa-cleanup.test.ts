import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminModule from "@/lib/mcp/tools/_admin";
import adminQaDataCleanup, { fingerprintQaBatch } from "@/lib/mcp/tools/admin-qa-data-cleanup";
import { issueConfirmToken, verifyConfirmToken } from "@/lib/mcp/tools/_confirm-token";

const state = vi.hoisted(() => ({
  usedNonces: new Set<string>(),
  isAdmin: true,
  deleteSpy: vi.fn(() => {
    throw new Error("Hard DELETE is forbidden in admin_qa_data_cleanup");
  }),
  updates: [] as Array<{ table: string; patch: Record<string, unknown>; ids: string[] }>,
  auditRows: [] as Array<Record<string, unknown>>,
  tables: {} as Record<string, Array<Record<string, unknown>>>,
}));

function makeCtx(authenticated = true, userId = "admin-1"): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getToken: () => (authenticated ? "admin-token" : ""),
    getUserId: () => (authenticated ? userId : null),
  } as unknown as ToolContext;
}

function installMocks() {
  vi.spyOn(adminModule, "requireAdmin").mockImplementation(async (ctx) => {
    if (!ctx.isAuthenticated()) {
      return { ok: false, code: "unauthenticated", error: "Sign in required" };
    }
    if (!state.isAdmin) {
      return { ok: false, code: "forbidden", error: "Admin access required" };
    }
    return { ok: true, userId: ctx.getUserId() as string };
  });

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
        in: (_col: string, vals: string[]) => {
          if (table === "account_classifications") {
            return Promise.resolve({
              data: rows.filter((r) => vals.includes(String(r.classification))),
              error: null,
            });
          }
          return chain;
        },
        limit: async () => ({ data: rows, error: null }),
        update: (patch: Record<string, unknown>) => ({
          in: async (_col: string, ids: string[]) => {
            state.updates.push({ table, patch, ids });
            for (const row of rows) {
              if (ids.includes(String(row.id))) {
                Object.assign(row, patch);
              }
            }
            return { error: null };
          },
        }),
        delete: state.deleteSpy,
      };
      return chain;
    },
  };

  vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as never);
}

describe("Spec 022 T059 (FR-028): admin_qa_data_cleanup", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    state.usedNonces = new Set();
    state.isAdmin = true;
    state.deleteSpy.mockClear();
    state.updates = [];
    state.auditRows = [];
    state.tables = {
      account_classifications: [
        { user_id: "test-owner-uuid", classification: "test" },
        { user_id: "internal-owner-uuid", classification: "internal" },
      ],
      products: [
        { id: "prod-qa-1", title: "[QA] Compression Tights", slug: "qa-tights", status: "published", is_active: true, created_by: "real-user" },
        { id: "prod-real-1", title: "ILWIR Pro Jersey", slug: "ilwir-pro-jersey", status: "published", is_active: true, created_by: "real-user" },
      ],
      articles: [
        { id: "art-probe-1", title: "Probe SEO Article", slug: "probe-article", status: "draft" },
        { id: "art-real-1", title: "Badminton in Kuala Lumpur", slug: "badminton-kl", status: "published" },
      ],
      sessions: [
        { id: "sess-owner-1", title: "Evening Futsal", slug: "evening-futsal", status: "scheduled", host_id: "test-owner-uuid" },
        { id: "sess-real-1", title: "Friday Night Bukit Jalil", slug: "friday-bukit-jalil", status: "scheduled", host_id: "real-host" },
      ],
      clubs: [
        { id: "club-qa-1", name: "qa-club-subang", slug: "qa-club-subang", status: "active", is_active: true, owner_id: "real-user" },
      ],
      leagues: [
        { id: "league-klklkk", name: "klklkk", slug: "klklkk-season", status: "active", organizer_id: "real-user" },
      ],
      tournaments: [
        { id: "tourn-kllll", name: "KLlll Cup", status: "upcoming", organizer_id: "internal-owner-uuid" },
      ],
    };
    installMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("refuses non-admin callers before scanning or mutating any table", async () => {
    state.isAdmin = false;
    const res: any = await (adminQaDataCleanup as any).handler(
      { reason: "Clean up QA probe fixtures after Phase D" },
      makeCtx(true, "player-1"),
    );

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("forbidden");
    expect(state.updates).toHaveLength(0);
    expect(state.deleteSpy).not.toHaveBeenCalled();
  });

  it("lists only QA/test/probe and test-owned rows on dry-run and issues a batch-bound confirm_token", async () => {
    const res: any = await (adminQaDataCleanup as any).handler(
      { reason: "Dry-run scan for QA and probe artifacts" },
      makeCtx(true, "admin-1"),
    );

    expect(res.isError).toBeFalsy();
    const preview = res.structuredContent.qa_cleanup_preview;
    expect(preview.mode).toBe("dry_run");
    // 022 Phase C M4: sessions are skipped (host cancel flow); the 'internal' owner sweep and the
    // unanchored 'KLlll Cup' name no longer match, so the batch is 4 rows, not 6.
    expect(preview.total_matched).toBe(4);
    expect(preview.skipped_tables).toEqual({ sessions: "use host cancel flow" });
    expect(preview.batch.products.map((r: any) => r.id)).toEqual(["prod-qa-1"]);
    expect(preview.batch.articles.map((r: any) => r.id)).toEqual(["art-probe-1"]);
    expect(preview.batch.sessions).toEqual([]);
    expect(preview.batch.clubs.map((r: any) => r.id)).toEqual(["club-qa-1"]);
    expect(preview.batch.leagues.map((r: any) => r.id)).toEqual(["league-klklkk"]);
    expect(preview.batch.tournaments).toEqual([]);
    expect(preview.confirm_token).toBeTruthy();
    expect(state.updates).toHaveLength(0);
    expect(state.deleteSpy).not.toHaveBeenCalled();
  });

  it("refuses apply when confirm_token is missing or invalid", async () => {
    const missingToken: any = await (adminQaDataCleanup as any).handler(
      { reason: "Attempt apply without confirm token", dry_run: false },
      makeCtx(true, "admin-1"),
    );
    expect(missingToken.isError).toBe(true);
    expect(missingToken.structuredContent.error.code).toBe("confirmation_required");

    const invalidToken: any = await (adminQaDataCleanup as any).handler(
      {
        reason: "Attempt apply with forged confirm token",
        confirm_token: "qa_cleanup.badhash.9999999999999.badsig",
      },
      makeCtx(true, "admin-1"),
    );
    expect(invalidToken.isError).toBe(true);
    expect(invalidToken.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(state.updates).toHaveLength(0);
    expect(state.deleteSpy).not.toHaveBeenCalled();
  });

  it("soft-archives the exact confirmed batch, writes an audit row, and never calls .delete()", async () => {
    const previewRes: any = await (adminQaDataCleanup as any).handler(
      { reason: "Preview QA rows before soft-archiving" },
      makeCtx(true, "admin-1"),
    );
    const token = previewRes.structuredContent.qa_cleanup_preview.confirm_token;

    const applyRes: any = await (adminQaDataCleanup as any).handler(
      {
        reason: "Archive confirmed QA batch after owner review",
        confirm_token: token,
      },
      makeCtx(true, "admin-1"),
    );

    expect(applyRes.isError).toBeFalsy();
    const result = applyRes.structuredContent.qa_cleanup_result;
    expect(result.mode).toBe("applied");
    expect(result.total_archived).toBe(4);
    expect(result.hard_deleted).toBe(0);
    expect(state.deleteSpy).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(4);

    // Real rows remain untouched
    const realProduct = state.tables.products.find((p) => p.id === "prod-real-1");
    expect(realProduct?.status).toBe("published");
    expect(realProduct?.is_active).toBe(true);

    // Audit row written
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]).toMatchObject({
      actor: "admin-1",
      action: "mcp.admin_qa_data_cleanup",
      entity: "qa_cleanup_batch",
    });

    // Replaying the same token is refused. The archived rows no longer match the batch
    // that was previewed, so the fingerprint check refuses it first.
    const replay: any = await (adminQaDataCleanup as any).handler(
      { reason: "Archive confirmed QA batch after owner review", confirm_token: token },
      makeCtx(true, "admin-1"),
    );
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_stale");
    expect(state.updates).toHaveLength(4);
  });

  it("binds the qa batch fingerprint into the confirm token (stale batch refused)", () => {
    const emptyBatch = {
      products: [{ id: "p1", table: "products" as const, label: "[QA] P1", slug: "qa-p1", status: "draft", owner_id: null, match_reason: "name_pattern" as const }],
      articles: [],
      sessions: [],
      clubs: [],
      leagues: [],
      tournaments: [],
    };
    const token = issueConfirmToken({
      actorId: "admin-1",
      tool: "admin_qa_data_cleanup",
      target: "qa_cleanup_batch",
      fingerprint: fingerprintQaBatch(emptyBatch),
    });
    const staleBatch = { ...emptyBatch, products: [] };
    expect(
      verifyConfirmToken({
        token,
        actorId: "admin-1",
        tool: "admin_qa_data_cleanup",
        target: "qa_cleanup_batch",
        fingerprint: fingerprintQaBatch(staleBatch),
      }),
    ).toEqual({ ok: false, code: "confirm_token_stale" });
  });

  it("refuses a token minted for another admin before any row is archived", async () => {
    const previewRes: any = await (adminQaDataCleanup as any).handler(
      { reason: "Preview QA rows before soft-archiving" },
      makeCtx(true, "admin-1"),
    );
    const token = previewRes.structuredContent.qa_cleanup_preview.confirm_token;

    const res: any = await (adminQaDataCleanup as any).handler(
      { reason: "Archive confirmed QA batch after owner review", confirm_token: token },
      makeCtx(true, "admin-2"),
    );

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(state.updates).toHaveLength(0);
    expect(state.auditRows).toHaveLength(0);
  });
});
