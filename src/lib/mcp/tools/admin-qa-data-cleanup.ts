/**
 * Spec 022 T059 (FR-028) — admin-only QA / test / probe data cleanup.
 *
 * Dry-run (`confirm_token` omitted): queries `products`, `articles`, `sessions`,
 * `clubs`, `leagues`, and `tournaments` for QA/test/probe rows matching name
 * patterns (`[QA]`, `qa-`, `test`, `probe`, `klklkk`, `KLlll`, case-insensitive)
 * plus rows owned by `account_classifications` `test` or `internal` accounts.
 * Returns the exact matched batch and issues a single-use `confirm_token` bound
 * to those exact row IDs.
 *
 * Apply (`confirm_token` provided): verifies `consumeConfirmationToken` against
 * the freshly matched batch and soft-archives every row in the batch (`is_active: false`
 * / `status: "archived"` / `status: "cancelled"`). NEVER hard-DELETEs any row.
 * Records a durable audit entry via `logAdminMutation`.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { classifyToolError, safeDatabaseError } from "../_telemetry";
import { errorResult, guardError, jsonResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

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

const QA_NAME_PATTERN = /(\[qa\]|qa-|\bqa\b|test|probe|klklkk|kllll)/i;
const CONFIRM_TTL_MS = 15 * 60 * 1000;
const consumedTokens = new Set<string>();

function signingKey(): string {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  return key || "ilwir-mcp-qa-cleanup-confirm-key";
}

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

export function fingerprintQaBatch(actorId: string, batch: QaBatchByTable): string {
  const canonical = canonicalBatchIds(batch);
  return createHash("sha256")
    .update(JSON.stringify({ actorId, batch: canonical }))
    .digest("hex");
}

export function issueConfirmationToken(args: {
  actorId: string;
  batch: QaBatchByTable;
  nowMs?: number;
}): string {
  const fp = fingerprintQaBatch(args.actorId, args.batch);
  const exp = (args.nowMs ?? Date.now()) + CONFIRM_TTL_MS;
  const body = `qa_cleanup.${fp}.${exp}`;
  const sig = createHmac("sha256", signingKey()).update(body).digest("hex");
  return `${body}.${sig}`;
}

export function consumeConfirmationToken(args: {
  token: string;
  actorId: string;
  batch: QaBatchByTable;
  nowMs?: number;
}): { ok: true } | { ok: false; code: string } {
  const parts = args.token.split(".");
  if (parts.length !== 4) return { ok: false, code: "confirm_token_invalid" };
  const [prefix, fp, expRaw, sig] = parts;
  if (prefix !== "qa_cleanup") return { ok: false, code: "confirm_token_invalid" };

  const expectedSig = createHmac("sha256", signingKey())
    .update(`${prefix}.${fp}.${expRaw}`)
    .digest("hex");
  try {
    if (!timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expectedSig, "hex"))) {
      return { ok: false, code: "confirm_token_invalid" };
    }
  } catch {
    return { ok: false, code: "confirm_token_invalid" };
  }

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= (args.nowMs ?? Date.now())) {
    return { ok: false, code: "confirm_token_expired" };
  }

  const expectedFp = fingerprintQaBatch(args.actorId, args.batch);
  if (fp !== expectedFp) {
    return { ok: false, code: "confirm_token_stale" };
  }

  if (consumedTokens.has(sig)) {
    return { ok: false, code: "confirm_token_replayed" };
  }
  consumedTokens.add(sig);
  return { ok: true };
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
    .in("classification", ["test", "internal"]);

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
    "Admin-only. Lists QA, test, and probe rows across products, articles, sessions, clubs, leagues, and tournaments matching [QA], qa-, test, probe, klklkk, KLlll or owned by test/internal accounts. First call returns the matched batch and a confirm_token. Second call with confirm_token soft-archives the exact batch (never hard-deletes) and writes an audit row.",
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

    if (!confirm_token || dry_run === true) {
      const token = issueConfirmationToken({
        actorId: guard.userId,
        batch,
      });
      return jsonResult(
        {
          mode: "dry_run",
          dry_run: true,
          confirmation_required: true,
          confirm_token: token,
          total_matched: totalMatched,
          counts_by_table: countsByTable,
          test_owner_count: testOwnerIds.length,
          batch,
          next_action:
            "Inspect the matched batch carefully. To soft-archive this exact batch, call admin_qa_data_cleanup again with confirm_token.",
        },
        "qa_cleanup_preview",
      );
    }

    const verified = consumeConfirmationToken({
      token: confirm_token,
      actorId: guard.userId,
      batch,
    });
    if (!verified.ok) {
      return errorResult(
        `QA cleanup refused (${verified.code}). Run a fresh dry-run preview first.`,
        verified.code,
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
          return { status: "cancelled", updated_at: nowIso };
        case "clubs":
          return { is_active: false, status: "archived", updated_at: nowIso };
        case "leagues":
          return { status: "archived", updated_at: nowIso };
        case "tournaments":
          return { status: "cancelled", updated_at: nowIso };
      }
    };

    for (const table of selectedTables) {
      const ids = batch[table].map((r) => r.id);
      if (ids.length === 0) continue;
      const patch = patchForTable(table);
      const { error: updErr } = await sb
        .from(table)
        .update(patch as never)
        .in("id", ids);
      if (updErr) {
        const safe = classifyDbError(updErr, "archive_failed");
        return errorResult(safe.message, safe.code);
      }
      archivedIdsByTable[table] = ids;
    }

    const totalArchived = Object.values(archivedIdsByTable).reduce((s, arr) => s + arr.length, 0);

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
        mode: "applied",
        ok: true,
        total_archived: totalArchived,
        hard_deleted: 0,
        archived_by_table: archivedIdsByTable,
      },
      "qa_cleanup_result",
    );
  },
});
