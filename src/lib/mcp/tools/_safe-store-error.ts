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
 */
export function safeStoreToolError(_tool: string, operation: string, error: unknown) {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code, message: `Could not ${operation}.` });
  return errorResult(mapped.message, mapped.code);
}
