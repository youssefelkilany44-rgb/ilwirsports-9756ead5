import { classifyToolError } from "../_telemetry";
import { errorResult } from "./_admin";

/**
 * Format service-role database failures without returning Postgres/PostgREST
 * messages to the MCP caller. Only the SQLSTATE is inspected; the message
 * passed to the classifier is an operation description owned by this server.
 */
export function safeStoreToolError(tool: string, operation: string, error: unknown) {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a store admin to check this operation.";
  return errorResult(`${tool}: ${mapped.message} — ${hint}`, mapped.code);
}
