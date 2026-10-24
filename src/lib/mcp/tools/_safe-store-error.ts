import { classifyToolError } from "../_telemetry";
import { errorResult } from "./_admin";

/**
 * Format service-role database failures without returning Postgres/PostgREST
 * messages to the MCP caller. Only the SQLSTATE is inspected; the message
 * passed to the classifier is an operation description owned by this server.
 *
 * m13: returns the code and a safe message only. The MCP normalizer adds the
 * tool name and hint, so this helper does not wrap the message a second time.
 * `tool` is kept in the signature so existing callers do not change.
 *
 * `failureCode` keeps the caller's specific code (read_failed, audit_failed, ...) for an error that
 * carries no SQLSTATE. Without it those failures collapsed to `uncaught`, which broke the code contract
 * the MCP callers branch on. A database error with a SQLSTATE keeps the classifier's code, even when
 * that code is `uncaught` (022-sm-error-mapping).
 */
export function safeStoreToolError(_tool: string, operation: string, error: unknown, failureCode?: string) {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code, message: `Could not ${operation}.` });
  const useFailureCode = failureCode !== undefined && !code && mapped.code === "uncaught";
  return errorResult(mapped.message, useFailureCode ? failureCode : mapped.code);
}

/**
 * C2-06 — carry a failed audit to the top level of the MCP response.
 *
 * `auditProductMutation` never blocks a mutation: the write already happened and
 * refusing it afterwards would be a lie about the state of the store. It is also
 * never silent — it returns `{ audit_failed: true, trace_id }`.
 *
 * The server functions spread that outcome into their return value, but the MCP
 * tools build a curated response and were dropping it, so an operator whose
 * audit row failed to write saw a clean success. This hoists it: the curated
 * payload stays exactly as it was, and the failure rides alongside it at the top
 * level where a caller can branch on it.
 */
export function withAuditOutcome<T extends Record<string, unknown>>(
  source: unknown,
  payload: T,
): T & { audit_failed?: true; trace_id?: string } {
  const audit = source as { audit_failed?: unknown; trace_id?: unknown } | null | undefined;
  if (!audit || audit.audit_failed !== true) return payload;
  return {
    ...payload,
    audit_failed: true,
    ...(typeof audit.trace_id === "string" ? { trace_id: audit.trace_id } : {}),
  };
}
