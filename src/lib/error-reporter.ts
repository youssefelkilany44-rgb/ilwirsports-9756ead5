import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { getLastServerFnBreadcrumb } from "@/lib/server-fn-client-breadcrumb";

export type ReportPayload = {
  source: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  context?: Record<string, unknown>;
};

const recent = new Map<string, number>();
const DEDUPE_MS = 30_000;

/**
 * Normalize a stack trace for fingerprinting:
 *  - drop the leading message line
 *  - strip URLs, query strings, and line:col suffixes
 *  - keep only the top 5 frames
 *  - lower-case + collapse whitespace
 */
export function normalizeStack(stack?: string | null): string {
  if (!stack) return "";
  const lines = stack.split("\n").map((l) => l.trim()).filter(Boolean);
  // Drop the first line if it looks like a message ("TypeError: ...")
  const frames = lines[0]?.match(/^[A-Z][\w]*Error/) ? lines.slice(1) : lines;
  return frames
    .slice(0, 5)
    .map((f) =>
      f
        .replace(/https?:\/\/[^\s)]+/g, "")
        .replace(/\?[^\s)]*/g, "")
        .replace(/:\d+:\d+/g, "")
        .replace(/\s+/g, " ")
        .toLowerCase(),
    )
    .join(" | ");
}

export function buildDedupeKey(source: string, message: string, stack?: string | null): string {
  const msg = (message || "").slice(0, 200);
  const norm = normalizeStack(stack);
  return `${source}::${msg}::${norm}`;
}

export async function reportClientError(p: ReportPayload): Promise<void> {
  try {
    const dedupeKey = buildDedupeKey(p.source, p.message, p.stack);
    const now = Date.now();
    const last = recent.get(dedupeKey);
    if (last && now - last < DEDUPE_MS) return;
    recent.set(dedupeKey, now);

    const sess = await currentSession();
    if (!sess?.access_token) {
      // No live session → the RPC will 401 and recurse. Drop silently.
      return;
    }
    const sessionId = sess.access_token.slice(-12);


    const breadcrumb = getLastServerFnBreadcrumb();
    if (breadcrumb) {
      console.warn("[blank-screen-serverfn-breadcrumb]", breadcrumb);
    }
    await supabase.rpc("report_client_error", {
      _source: p.source,
      _message: p.message.slice(0, 2000),
      _stack: p.stack ? p.stack.slice(0, 8000) : null,
      _route: p.route ?? (typeof window !== "undefined" ? window.location.pathname : null),
      _user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      _session_id: sessionId,
      _context: { ...(p.context ?? {}), lastServerFnBreadcrumb: breadcrumb } as any,
      _dedupe_key: dedupeKey,
    } as any);
  } catch (e) {
    console.warn("[error-reporter] failed", e);
  }
}
