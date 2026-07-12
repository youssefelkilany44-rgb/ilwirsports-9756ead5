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
const BROWSER_INSTANCE_KEY = "ilwir.err.instance";

/**
 * Random, non-identifying browser-instance hash used only to correlate error
 * occurrences from the same tab across time. Never contains user data.
 */
function getBrowserInstanceHash(): string | null {
  if (typeof window === "undefined") return null;
  try {
    let h = localStorage.getItem(BROWSER_INSTANCE_KEY);
    if (!h) {
      h = (crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2))
        .replace(/-/g, "")
        .slice(0, 24);
      localStorage.setItem(BROWSER_INSTANCE_KEY, h);
    }
    return h;
  } catch {
    return null;
  }
}

export function normalizeStack(stack?: string | null): string {
  if (!stack) return "";
  const lines = stack
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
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

async function postFallback(
  p: ReportPayload,
  dedupeKey: string,
  hash: string | null,
): Promise<void> {
  try {
    await fetch("/api/public/log-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        source: p.source,
        message: p.message.slice(0, 2000),
        stack: p.stack ? p.stack.slice(0, 8000) : undefined,
        url: p.route ?? (typeof window !== "undefined" ? window.location.pathname : undefined),
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
        phase: "runtime",
        dedupeKey,
        browserInstanceHash: hash,
        context: p.context ?? {},
      }),
    });
  } catch {
    // best-effort only
  }
}

export async function reportClientError(p: ReportPayload): Promise<void> {
  try {
    const dedupeKey = buildDedupeKey(p.source, p.message, p.stack);
    const now = Date.now();
    const last = recent.get(dedupeKey);
    if (last && now - last < DEDUPE_MS) return;
    recent.set(dedupeKey, now);

    const hash = getBrowserInstanceHash();
    const sess = await currentSession();

    // Anonymous / pre-login path: route through the hardened public endpoint
    // so guest errors are no longer silently dropped.
    if (!sess?.access_token) {
      await postFallback(p, dedupeKey, hash);
      return;
    }

    const sessionId = sess.access_token.slice(-12);
    const breadcrumb = getLastServerFnBreadcrumb();
    if (breadcrumb) console.warn("[blank-screen-serverfn-breadcrumb]", breadcrumb);

    // Prefer the enhanced RPC (grouped + per-occurrence). Fall back to the
    // legacy RPC if the new one isn't reachable for any reason.
    const args = {
      _source: p.source,
      _message: p.message.slice(0, 2000),
      _stack: p.stack ? p.stack.slice(0, 8000) : null,
      _route: p.route ?? (typeof window !== "undefined" ? window.location.pathname : null),
      _user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      _session_id: sessionId,
      _context: { ...(p.context ?? {}), lastServerFnBreadcrumb: breadcrumb } as any,
      _dedupe_key: dedupeKey,
    };
    const { error } = await supabase.rpc("report_client_occurrence", {
      ...args,
      _browser_instance_hash: hash,
    } as any);
    if (error) {
      await supabase.rpc("report_client_error", args as any);
    }
  } catch (e) {
    console.warn("[error-reporter] failed", e);
  }
}
