/**
 * Spec 022 T059 (FR-028) — admin-only QA / test / probe data cleanup.
 *
 * Dry-run (`confirm_token` omitted): queries `products`, `articles`, `clubs`,
 * `leagues`, and `tournaments` for QA/test/probe rows matching anchored name
 * patterns (`[QA]`, `qa-`, `probe`, `klklkk`, `KLl+`, case-insensitive) plus
 * rows owned by `account_classifications` `test` accounts. Returns the exact
 * matched batch and issues a single-use `confirm_token` bound to those row IDs.
 *
 * Sessions are never part of a batch: a session is cancelled through the host
 * cancel flow, so it is reported as skipped ("use host cancel flow").
 *
 * Apply (`confirm_token` provided): verifies the token (actor, tool, batch fingerprint)
 * against the freshly matched batch, spends it via `redeemConfirmTokens`, and soft-archives
 * every row in the batch (`is_active: false` / `status: "archived"`). One UPDATE statement
 * per table; a failing table is reported without stopping the others. NEVER hard-DELETEs any row.
 * Records a durable audit entry via `logAdminMutation`.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { classifyToolError, safeDatabaseError } from "../_telemetry";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";

const TOOL_NAME = "admin_qa_data_cleanup";
const QA_BATCH_TARGET = "qa_cleanup_batch";

export const QA_CLEANUP_TABLES = [
  "products",
  "articles",
  "sessions",
  "clubs",
  "leagues",
  "tournaments",
] as const;

export type QaCleanupTable = (typeof QA_CLEANUP_TABLES)[number];

export type QaMatchedRow = {
  id: string;
  table: QaCleanupTable;
  label: string;
  slug: string | null;
  status: string | null;
  owner_id: string | null;
  match_reason: "name_pattern" | "test_account_owner" | "both";
};

export type QaBatchByTable = Record<QaCleanupTable, QaMatchedRow[]>;

/** Anchored on purpose: "Latest", "Contest" and "Fastest" must not match. */
const QA_NAME_PATTERN = /^\[qa\]|\bqa-|\bprobe\b|^klklkk$|^KLl+$/i;

/** Tables a batch never touches, with the reason shown to the admin. */
const SKIPPED_TABLE_REASONS: Partial<Record<QaCleanupTable, string>> = {
  sessions: "use host cancel flow",
};

export function matchesQaPattern(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return QA_NAME_PATTERN.test(value.trim());
}

export function canonicalBatchIds(batch: QaBatchByTable): Record<QaCleanupTable, string[]> {
  return {
    products: (batch.products ?? []).map((r) => r.id).sort(),
    articles: (batch.articles ?? []).map((r) => r.id).sort(),
    sessions: (batch.sessions ?? []).map((r) => r.id).sort(),
    clubs: (batch.clubs ?? []).map((r) => r.id).sort(),
    leagues: (batch.leagues ?? []).map((r) => r.id).sort(),
    tournaments: (batch.tournaments ?? []).map((r) => r.id).sort(),
  };
}

/** Fingerprint of the exact matched batch (row ids per table). Recomputed at apply time. */
export function fingerprintQaBatch(batch: QaBatchByTable): string {
  return fingerprintConfirmState(canonicalBatchIds(batch));
}

function classifyDbError(err: unknown, fallbackCode: string) {
  const classified = classifyToolError(err);
  if (classified.code !== "uncaught") return classified;
  const sqlstate = err && typeof err === "object" ? (err as { code?: unknown }).code : undefined;
  return safeDatabaseError(sqlstate, fallbackCode);
}

function isAlreadyArchived(table: QaCleanupTable, row: Record<string, unknown>): boolean {
  const status = typeof row.status === "string" ? row.status.toLowerCase() : "";
  if (status === "archived" || status === "cancelled" || status === "withdrawn") return true;
  if ((table === "products" || table === "clubs") && row.is_active === false && status === "archived") {
    return true;
  }
  if (table === "products" && row.archived_at) return true;
  return false;
}

function extractOwnerId(row: Record<string, unknown>): string | null {
  for (const key of ["created_by", "host_id", "owner_id", "organizer_id", "user_id"]) {
    const val = row[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return null;
}

async function scanQaBatch(
  sb: ReturnType<typeof supabaseServiceRole>,
  selectedTables: readonly QaCleanupTable[],
  limitPerTable: number,
): Promise<{ ok: true; batch: QaBatchByTable; testOwnerIds: string[] } | { ok: false; error: { code: string; message: string } }> {
  const { data: classifications, error: classErr } = await sb
    .from("account_classifications")
    .select("user_id, classification")
    .in("classification", ["test"]);

  if (classErr) {
    const safe = classifyDbError(classErr, "read_failed");
    return { ok: false, error: { code: safe.code, message: safe.message } };
  }

  const testOwnerSet = new Set<string>(
    ((classifications ?? []) as Array<{ user_id?: unknown }>)
      .map((r) => (typeof r.user_id === "string" ? r.user_id : ""))
      .filter(Boolean),
  );

  const batch: QaBatchByTable = {
    products: [],
    articles: [],
    sessions: [],
    clubs: [],
    leagues: [],
    tournaments: [],
  };

  const selectMap: Record<QaCleanupTable, string> = {
    products: "id, title, slug, status, is_active, archived_at, created_by",
    articles: "id, title, slug, status",
    sessions: "id, title, slug, status, host_id",
    clubs: "id, name, slug, status, is_active, owner_id, created_by",
    leagues: "id, name, slug, status, organizer_id, created_by",
    tournaments: "id, name, status, organizer_id, created_by",
  };

  for (const table of selectedTables) {
    if (SKIPPED_TABLE_REASONS[table]) continue;
    const { data: rows, error } = await sb
      .from(table)
      .select(selectMap[table])
      .limit(limitPerTable);

    if (error) {
      const safe = classifyDbError(error, "read_failed");
      return { ok: false, error: { code: safe.code, message: safe.message } };
    }

    for (const raw of (rows ?? []) as unknown as Array<Record<string, unknown>>) {
      if (!raw || typeof raw.id !== "string") continue;
      if (isAlreadyArchived(table, raw)) continue;

      const label = String(raw.title ?? raw.name ?? "");
      const slug = typeof raw.slug === "string" ? raw.slug : null;
      const ownerId = extractOwnerId(raw);
      const patternHit = matchesQaPattern(label) || matchesQaPattern(slug);
      const ownerHit = Boolean(ownerId && testOwnerSet.has(ownerId));

      if (!patternHit && !ownerHit) continue;

      batch[table].push({
        id: raw.id,
        table,
        label,
        slug,
        status: typeof raw.status === "string" ? raw.status : null,
        owner_id: ownerId,
        match_reason: patternHit && ownerHit ? "both" : patternHit ? "name_pattern" : "test_account_owner",
      });
    }
  }

  return { ok: true, batch, testOwnerIds: [...testOwnerSet] };
}

export default defineTool({
  name: "admin_qa_data_cleanup",
  title: "Admin: QA / test / probe data cleanup (dry-run -> confirm_token)",
  description:
    "Admin-only. Lists QA and probe rows across products, articles, clubs, leagues, and tournaments matching [QA] at the start, qa- , probe, klklkk, KLl+ (anchored) or owned by test accounts. Sessions are skipped (use the host cancel flow). First call returns the matched batch and a confirm_token. Second call with confirm_token soft-archives the exact batch (never hard-deletes), reports per-table results and writes an audit row. Requires reason (>= 8 characters).",
  inputSchema: {
    reason: z.string().trim().min(8).max(500),
    confirm_token: z.string().max(512).optional(),
    dry_run: z.boolean().optional(),
    tables: z.array(z.enum(QA_CLEANUP_TABLES)).optional(),
    limit_per_table: z.number().int().min(1).max(200).default(100).optional(),
    trace_id: z.string().max(128).optional().nullable(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  handler: async (
    { reason, confirm_token, dry_run, tables, limit_per_table = 100, trace_id },
    ctx,
  ) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    const normalizedReason = typeof reason === "string" ? reason.trim() : "";
    if (normalizedReason.length < 8) {
      return errorResult("A reason of at least 8 characters is required.", "invalid_input");
    }

    if (dry_run === false && !confirm_token) {
      return errorResult(
        "Archiving QA rows requires a confirm_token issued by the dry-run preview.",
        "confirmation_required",
      );
    }

    const selectedTables = tables?.length ? tables : QA_CLEANUP_TABLES;
    const sb = supabaseServiceRole();
    const scanned = await scanQaBatch(sb, selectedTables, limit_per_table);
    if (!scanned.ok) {
      return errorResult(scanned.error.message, scanned.error.code);
    }

    const { batch, testOwnerIds } = scanned;
    const countsByTable = Object.fromEntries(
      QA_CLEANUP_TABLES.map((t) => [t, batch[t].length]),
    ) as Record<QaCleanupTable, number>;
    const totalMatched = Object.values(countsByTable).reduce((acc, n) => acc + n, 0);
    const skippedTables = Object.fromEntries(
      selectedTables.filter((t) => SKIPPED_TABLE_REASONS[t]).map((t) => [t, SKIPPED_TABLE_REASONS[t]]),
    );

    if (!confirm_token || dry_run === true) {
      let token: string;
      try {
        token = issueConfirmToken({
          actorId: guard.userId,
          tool: TOOL_NAME,
          target: QA_BATCH_TARGET,
          fingerprint: fingerprintQaBatch(batch),
        });
      } catch {
        return errorResult("QA cleanup preview unavailable: confirm signing is not configured.", "confirm_unavailable");
      }
      return jsonResult(
        {
          mode: "dry_run",
          dry_run: true,
          confirmation_required: true,
          confirm_token: token,
          total_matched: totalMatched,
          counts_by_table: countsByTable,
          skipped_tables: skippedTables,
          test_owner_count: testOwnerIds.length,
          batch,
          next_action:
            "Inspect the matched batch carefully. To soft-archive this exact batch, call admin_qa_data_cleanup again with confirm_token.",
        },
        "qa_cleanup_preview",
      );
    }

    let redeemed: Awaited<ReturnType<typeof redeemConfirmTokens>>;
    try {
      redeemed = await redeemConfirmTokens(sb, {
        actorId: guard.userId,
        tool: TOOL_NAME,
        entries: [{ token: confirm_token, target: QA_BATCH_TARGET, fingerprint: fingerprintQaBatch(batch) }],
      });
    } catch {
      return errorResult("QA cleanup apply unavailable: confirm signing is not configured.", "confirm_unavailable");
    }
    if (!redeemed.ok) {
      return errorResult(
        `QA cleanup refused (${redeemed.code}). Run a fresh dry-run preview first.`,
        redeemed.code,
      );
    }

    const nowIso = new Date().toISOString();
    const archivedIdsByTable: Record<QaCleanupTable, string[]> = {
      products: [],
      articles: [],
      sessions: [],
      clubs: [],
      leagues: [],
      tournaments: [],
    };

    const patchForTable = (table: QaCleanupTable): Record<string, unknown> => {
      switch (table) {
        case "products":
          return { is_active: false, status: "archived", archived_at: nowIso, updated_at: nowIso };
        case "articles":
          return { status: "archived", updated_at: nowIso };
        case "sessions":
          // Unreachable: sessions are never in a batch. Session status changes go through the host cancel flow.
          throw new Error("sessions are cancelled through the host cancel flow, not this tool");
        case "clubs":
          return { is_active: false, status: "archived", updated_at: nowIso };
        case "leagues":
          return { status: "archived", updated_at: nowIso };
        case "tournaments":
          return { status: "cancelled", updated_at: nowIso };
      }
    };

    // One UPDATE statement per table. A failing table is recorded and the
    // loop continues, so the admin sees exactly which tables archived.
    const resultByTable: Record<string, { status: "archived" | "failed" | "empty"; count: number; code?: string }> = {};
    for (const table of selectedTables) {
      const ids = batch[table].map((r) => r.id);
      if (ids.length === 0) {
        resultByTable[table] = { status: "empty", count: 0 };
        continue;
      }
      const { error: updErr } = await sb
        .from(table)
        .update(patchForTable(table) as never)
        .in("id", ids);
      if (updErr) {
        const safe = classifyDbError(updErr, "archive_failed");
        resultByTable[table] = { status: "failed", count: 0, code: safe.code };
        continue;
      }
      archivedIdsByTable[table] = ids;
      resultByTable[table] = { status: "archived", count: ids.length };
    }

    const totalArchived = Object.values(archivedIdsByTable).reduce((s, arr) => s + arr.length, 0);
    const failedTables = Object.entries(resultByTable)
      .filter(([, r]) => r.status === "failed")
      .map(([t]) => t);

    try {
      await logAdminMutation(sb, guard.userId, "mcp.admin_qa_data_cleanup", {
        tool: "admin_qa_data_cleanup",
        table: "qa_cleanup_batch",
        traceId: trace_id ?? null,
        dryRun: false,
        rows: archivedIdsByTable,
        rowCount: totalArchived,
        extra: {
          reason: normalizedReason,
          counts_by_table: countsByTable,
          results_by_table: resultByTable,
          skipped_tables: skippedTables,
          hard_deleted: 0,
        },
      });
    } catch {
      return errorResult(
        "QA batch archived, but the audit log entry could not be recorded.",
        "audit_failed",
      );
    }

    return jsonResult(
      {
        mode: failedTables.length === 0 ? "applied" : "partial",
        ok: failedTables.length === 0,
        total_archived: totalArchived,
        hard_deleted: 0,
        archived_by_table: archivedIdsByTable,
        results_by_table: resultByTable,
        failed_tables: failedTables,
        skipped_tables: skippedTables,
      },
      "qa_cleanup_result",
    );
  },
});
