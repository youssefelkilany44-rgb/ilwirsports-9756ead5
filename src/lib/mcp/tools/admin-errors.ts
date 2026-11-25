import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { listAdminRpcErrors } from "@/lib/admin/rpc-errors.functions";
import { listSwErrors } from "@/lib/admin/sw-errors.functions";
import { errorResult, requireAdmin, supabaseServiceRole } from "./_admin";
import { requestMatchesStaffContext } from "./_admin-pulse";
// m11: a copy of the 021 phase-d baseline, so the specs/ tree is not bundled into the MCP worker.
import errorBaselineRaw from "../data/errors-baseline.json?raw";
import {safeText,safeRoute,safeSource} from "./_safe-error-projection";

type BaselineRow = { source?: unknown; route?: unknown; message?: unknown; occurrences?: unknown };
type ErrorBaseline = {
  _meta?: { taken_at?: unknown; note?: unknown };
  errors?: BaselineRow[];
};

type ClientErrorRow = {
  source?: unknown;
  route?: unknown;
  message?: unknown;
  created_at?: unknown;
  first_seen_at?: unknown;
  last_seen_at?: unknown;
  occurrences?: unknown;
  dedupe_key?: unknown;
};

type SafeGroup = {
  group_id: string;
  source: string;
  route: string;
  message: string;
  first_seen: string | null;
  last_seen: string | null;
  occurrences: number;
  dedupe_keys: string[];
};

const BASELINE_PATH = "specs/021-trust-admin-mcp-closure/evidence/phase-d/errors-baseline.json";
const BASELINE = JSON.parse(errorBaselineRaw) as ErrorBaseline;
const SAFE_SW_KINDS = new Set(["error", "unhandledrejection", "fetch", "notificationclick", "backgroundmessage"]);
const SAFE_RPC_ACTIONS = new Set([
  "acknowledgeEmailAlert",
  "admin_login_attempt",
  "backfillMissionXp",
  "checkDataApiGrants",
  "checkOnboardingForUser",
  "getAdminDebugSnapshot",
  "getAuthEmailDiagnostics",
  "getUserXpAudit",
  "listAdminAuditLog",
  "listEmailAlerts",
  "listEmailDispatches",
  "listRecentEmailSendFailures",
  "preview",
  "recordAdminLoginAttempt",
  "reapStaleEmailDispatches",
  "resend",
]);

function safeContextCode(value: unknown, allowlist: ReadonlySet<string>): string | null {
  return typeof value === "string" && allowlist.has(value) ? value : null;
}

function safeTimestamp(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

function safeCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

async function fingerprint(source: string, route: string, message: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${source}\u0000${route}\u0000${message}`);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeGroupFields(row: ClientErrorRow | BaselineRow) {
  return {
    source: safeSource(row.source),
    route: safeRoute(row.route),
    message: safeText(row.message) ?? "No safe message available.",
  };
}

function compareTimestamps(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return Date.parse(left) <= Date.parse(right) ? left : right;
}

function laterTimestamp(left: string | null, right: string | null): string | null {
  if (!left) return right;
  if (!right) return left;
  return Date.parse(left) >= Date.parse(right) ? left : right;
}

async function groupClientErrors(rows: ClientErrorRow[]): Promise<SafeGroup[]> {
  const groups = new Map<string, SafeGroup>();
  for (const row of rows) {
    const fields = safeGroupFields(row);
    const groupId = await fingerprint(fields.source, fields.route, fields.message);
    const firstSeen = safeTimestamp(row.first_seen_at ?? row.created_at);
    const lastSeen = safeTimestamp(row.last_seen_at ?? row.created_at);
    const current = groups.get(groupId);
    if (current) {
      current.occurrences += safeCount(row.occurrences) || 1;
      current.first_seen = compareTimestamps(current.first_seen, firstSeen);
      current.last_seen = laterTimestamp(current.last_seen, lastSeen);
      if (typeof row.dedupe_key === "string" && row.dedupe_key.length > 0) current.dedupe_keys.push(row.dedupe_key);
      continue;
    }
    groups.set(groupId, {
      group_id: groupId,
      ...fields,
      first_seen: firstSeen,
      last_seen: lastSeen,
      occurrences: safeCount(row.occurrences) || 1,
      dedupe_keys: typeof row.dedupe_key === "string" && row.dedupe_key.length > 0 ? [row.dedupe_key] : [],
    });
  }
  return [...groups.values()].sort((left, right) => right.occurrences - left.occurrences || (right.last_seen ?? "").localeCompare(left.last_seen ?? ""));
}

async function baselineComparison(groups: SafeGroup[], currentReadComplete: boolean) {
  const baselineRows = Array.isArray(BASELINE.errors) ? BASELINE.errors : [];
  const baselineIds = new Set<string>();
  let baselineOccurrences = 0;
  for (const row of baselineRows) {
    const fields = safeGroupFields(row);
    baselineIds.add(await fingerprint(fields.source, fields.route, fields.message));
    baselineOccurrences += safeCount(row.occurrences);
  }
  const currentIds = new Set(groups.map((group) => group.group_id));
  const matched = groups.filter((group) => baselineIds.has(group.group_id)).length;
  return {
    source: BASELINE_PATH,
    captured_at: safeTimestamp(BASELINE._meta?.taken_at),
    scope: "store_only",
    complete: false,
    baseline_rows: baselineRows.length,
    baseline_occurrences: baselineOccurrences,
    matched_group_count: matched,
    unbaselined_group_count: Math.max(0, groups.length - matched),
    baseline_groups_not_seen: currentReadComplete
      ? [...baselineIds].filter((groupId) => !currentIds.has(groupId)).length
      : null,
    current_read_complete: currentReadComplete,
    new_group_count: null,
    note: "The available 2026-10-20 snapshot is store-scoped and may be incomplete; unmatched groups and other sources are not classified as new.",
  };
}

function safeAuxiliaryError(row: Record<string, unknown>, source: "firebase-sw" | "admin-rpc") {
  const context = row.context && typeof row.context === "object" ? (row.context as Record<string, unknown>) : {};
  const kind = safeContextCode(context.kind, SAFE_SW_KINDS);
  const action = safeContextCode(context.action, SAFE_RPC_ACTIONS);
  return {
    source,
    kind,
    action,
    route: safeRoute(row.route),
    message: safeText(row.message) ?? "No safe message available.",
    first_seen: safeTimestamp(row.created_at),
    last_seen: safeTimestamp(row.last_seen_at),
    occurrences: safeCount(row.occurrences) || 1,
    critical: typeof context.critical === "boolean" ? context.critical : null,
  };
}

function safeOccurrence(row: Record<string, unknown>) {
  const fields = safeGroupFields(row);
  return {
    occurred_at: safeTimestamp(row.occurred_at),
    ...fields,
    actor_kind: typeof row.user_id === "string" && row.user_id.length > 0 ? "user" : "anon",
  };
}

function failureResult(error: unknown) {
  const status = typeof error === "object" && error ? (error as { status?: unknown }).status : null;
  if (status === 401) return errorResult("Sign in again to use this tool.", "unauthenticated");
  if (status === 403) return errorResult("Admin access is required to view error reports.", "forbidden");
  return errorResult("Could not load the error reports safely.", "error_report_read_failed");
}

export default defineTool({
  name: "admin_errors",
  title: "Admin: grouped error reports",
  description:
    "Admin-only, read-only error overview for all routes, including client, service-worker and RPC reports. Messages are redacted and stack/context details are omitted. The available historical baseline covers only store errors; other groups are explicitly unbaselined. Provide a reason of at least eight characters.",
  inputSchema: {
    reason: z.string().trim().min(8).max(500).describe("Why this error overview is needed; recorded in MCP call telemetry."),
    limit: z.number().int().min(1).max(100).default(50),
    group_id: z.string().regex(/^[a-f0-9]{64}$/i).optional().describe("Safe group fingerprint returned by this tool; fetches occurrence details for that group."),
    occurrence_limit: z.number().int().min(1).max(100).default(20),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ reason: _reason, limit, group_id, occurrence_limit }, ctx: ToolContext) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in again to use this tool.", "unauthenticated");
    if (!requestMatchesStaffContext(ctx)) {
      return errorResult("The authenticated MCP identity does not match the active request.", "auth_context_mismatch");
    }
    const guard = await requireAdmin(ctx);
    if (!guard.ok) {
      if (guard.code === "unauthenticated") return errorResult("Sign in again to use this tool.", guard.code);
      if (guard.code === "forbidden") return errorResult("Admin access is required to view error reports.", "forbidden");
      return errorResult("Admin access could not be verified right now.", "role_check_failed");
    }

    try {
      const pageLimit = limit ?? 50;
      const { data, error, count } = await supabaseServiceRole()
        .from("client_errors")
        .select("source, route, message, created_at, first_seen_at, last_seen_at, occurrences, dedupe_key", { count: "exact" })
        .order("last_seen_at", { ascending: false })
        .limit(pageLimit);
      if (error) return errorResult("Could not load client error groups.", "error_report_read_failed");

      const clientRows = (data ?? []) as ClientErrorRow[];
      const groups = await groupClientErrors(clientRows);
      const complete = typeof count === "number" && count <= clientRows.length;
      const [swRows, rpcRows] = await Promise.all([
        listSwErrors({ data: { limit: pageLimit } }),
        listAdminRpcErrors({ data: { limit: pageLimit } }),
      ]);

      let occurrences: Record<string, unknown> | null = null;
      if (group_id) {
        const selected = groups.find((group) => group.group_id === group_id);
        if (!selected) return errorResult("That error group is not in the current result page; refresh the overview.", "not_found");
        const dedupeKeys = [...new Set(selected.dedupe_keys)].slice(0, 5);
        if (!dedupeKeys.length) return errorResult("Occurrence details are unavailable for that error group.", "not_found");
        // This MCP request has already passed the request-bound admin guard above.
        // Do not call an unrelated TanStack serverFn here: its cookie-bound auth
        // middleware lacks the MCP bearer context and makes drill-down fail.
        // Project only fields needed for safe diagnostics; never fetch context,
        // browser identifiers, IPs, stack traces, user contact or raw user agents.
        const pageLimit = occurrence_limit ?? 20;
        const detailPages = await Promise.all(dedupeKeys.map(async (dedupeKey) => {
          const { data: detailRows, count, error: detailError } = await supabaseServiceRole()
            .from("client_error_occurrences")
            .select("route,source,message,occurred_at,user_id", { count: "exact" })
            .eq("dedupe_key", dedupeKey)
            .order("occurred_at", { ascending: false })
            .limit(pageLimit);
          if (detailError) throw new Error("occurrence_read_failed");
          return {
            total: typeof count === "number" ? count : (detailRows ?? []).length,
            rows: (detailRows ?? []) as Array<Record<string, unknown>>,
          };
        }));
        const occurrenceRows = detailPages
          .flatMap((page) => page.rows)
          .sort((a, b) =>
            Date.parse(String(b.occurred_at ?? "")) - Date.parse(String(a.occurred_at ?? "")),
          );
        occurrences = {
          total: detailPages.reduce((sum, page) => sum + page.total, 0),
          rows: occurrenceRows.slice(0, pageLimit).map((row) => safeOccurrence(row)),
          groups_queried: dedupeKeys.length,
          more_rows_may_exist:
            dedupeKeys.length < selected.dedupe_keys.length ||
            detailPages.some((page) => page.total > page.rows.length) ||
            occurrenceRows.length > pageLimit,
        };
      }

      const payload = {
        client_error_groups: groups.map(({ dedupe_keys: _dedupeKeys, ...group }) => group),
        client_error_page: {
          rows_returned: clientRows.length,
          total_rows: typeof count === "number" ? count : null,
          complete,
        },
        sw_errors: (swRows ?? []).map((row: Record<string, unknown>) => safeAuxiliaryError(row, "firebase-sw")),
        rpc_errors: (rpcRows ?? []).map((row: Record<string, unknown>) => safeAuxiliaryError(row, "admin-rpc")),
        baseline_diff: await baselineComparison(groups, complete),
        occurrences,
      };
      return {
        content: [{ type: "text" as const, text: JSON.stringify(payload) }],
        structuredContent: payload,
      };
    } catch (error) {
      return failureResult(error);
    }
  },
});
