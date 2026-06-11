/**
 * Client-side helper for admin RPC server-fn calls.
 *
 * Pattern:
 *   try { await someAdminFn({ data }) }
 *   catch (e) { handleAdminRpcError(e, "someAdminFn") }
 *
 * Shows a Sonner toast only when the server tagged the error as CRITICAL.
 */
import { toast } from "sonner";

export function handleAdminRpcError(err: unknown, fallbackAction = "admin action") {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.startsWith("[CRITICAL]")) {
    toast.error("Admin action failed", {
      description: msg.replace(/^\[CRITICAL\]\s*/, "").slice(0, 240),
    });
  }
  // Re-surface for callers that want their own UI handling.
  throw err;
}
