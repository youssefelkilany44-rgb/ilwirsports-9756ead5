/**
 * Server-side error reporter. Mirrors the client `reportClientError` shape
 * but writes via the service-role admin client so it works during SSR /
 * server-fn / route handler crashes where there is no user session.
 *
 * Best-effort: never throws. Failures fall back to console.error so they
 * still surface in Server Logs.
 */
import { normalizeStack, buildDedupeKey } from "./error-reporter";

export type ServerReportPayload = {
  source: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  context?: Record<string, unknown>;
};

const recent = new Map<string, number>();
const DEDUPE_MS = 30_000;

export async function reportServerError(p: ServerReportPayload): Promise<void> {
  try {
    const dedupeKey = buildDedupeKey(p.source, p.message, p.stack);
    const now = Date.now();
    const last = recent.get(dedupeKey);
    if (last && now - last < DEDUPE_MS) return;
    recent.set(dedupeKey, now);

    // Always log structured to Server Logs even if RPC fails.
    console.error(`[server-error] source=${p.source} route=${p.route ?? "-"} msg=${p.message}`, {
      stack_norm: normalizeStack(p.stack),
      context: p.context,
    });

    // Lazy import so this module is safe to load in any context.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.rpc("report_client_error", {
      _source: p.source,
      _message: p.message.slice(0, 2000),
      _stack: p.stack ? p.stack.slice(0, 8000) : null,
      _route: p.route ?? null,
      _user_agent: "server",
      _session_id: null,
      _context: (p.context ?? {}) as never,
      _dedupe_key: dedupeKey,
    } as never);
  } catch (e) {
    console.warn("[error-reporter.server] failed", e);
  }
}

export function toReport(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) return { message: error.message, stack: error.stack };
  if (typeof error === "string") return { message: error };
  try {
    return { message: JSON.stringify(error) };
  } catch {
    return { message: String(error) };
  }
}
