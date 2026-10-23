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
