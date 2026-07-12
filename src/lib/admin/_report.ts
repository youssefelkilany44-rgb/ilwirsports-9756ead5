/**
 * Shared error-reporting wrapper for admin RPC server functions.
 *
 * Goals:
 *  - Structured reporting via `reportServerError` (NOT bare console.error)
 *  - Sanitize arguments before sending (drop tokens, long strings, blobs)
 *  - Dedupe is inherited from `reportServerError` (30s window)
 *  - Mark CRITICAL ops so callers can surface a toast in the UI
 */
import { reportServerError, toReport } from "@/lib/error-reporter.server";

const SENSITIVE_KEYS =
  /^(password|token|access[_-]?token|refresh[_-]?token|secret|api[_-]?key|authorization|cookie|session)$/i;

export function sanitizeArgs(args: unknown): unknown {
  if (args == null) return null;
  if (typeof args !== "object") return args;
  if (Array.isArray(args)) return args.slice(0, 20).map(sanitizeArgs);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.test(k)) {
      out[k] = "[redacted]";
      continue;
    }
    if (typeof v === "string") {
      out[k] = v.length > 500 ? v.slice(0, 500) + "…" : v;
      continue;
    }
    if (v instanceof Date) {
      out[k] = v.toISOString();
      continue;
    }
    if (v && typeof v === "object") {
      out[k] = sanitizeArgs(v);
      continue;
    }
    out[k] = v;
  }
  return out;
}

export type AdminRpcOpts = {
  /** Function name (e.g. "listAdminAuditLog"). */
  action: string;
  /** Validated input passed to the handler. */
  args?: unknown;
  /** Mark as CRITICAL — caller-side wrapper will toast on failure. */
  critical?: boolean;
};

/**
 * Wrap a handler body. Catches, reports, rethrows.
 * Throws an Error tagged with `[CRITICAL]` when opts.critical is true so the
 * client wrapper (`handleAdminRpcError`) can show a toast.
 */
export async function withAdminErrorReporting<T>(
  opts: AdminRpcOpts,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    const { message, stack } = toReport(e);
    await reportServerError({
      source: "admin-rpc",
      message: `${opts.action}: ${message}`,
      stack,
      context: {
        action: opts.action,
        critical: !!opts.critical,
        args: sanitizeArgs(opts.args),
      },
    });
    const prefix = opts.critical ? "[CRITICAL] " : "";
    const wrapped = new Error(`${prefix}${opts.action}: ${message}`);
    (wrapped as Error & { cause?: unknown }).cause = e;
    throw wrapped;
  }
}
