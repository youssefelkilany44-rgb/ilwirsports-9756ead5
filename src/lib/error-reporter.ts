import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { getLastServerFnBreadcrumb } from "@/lib/server-fn-client-breadcrumb";
import { isBackendUnavailableError } from "@/lib/query-client";

export type ReportPayload = {
  source: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  context?: Record<string, unknown>;
};

const recent = new Map<string, number>();
const DEDUPE_MS = 5 * 60_000;
const BROWSER_INSTANCE_KEY = "ilwir.err.instance";

// Client-side circuit breaker: reports are written to the same database the
// app reads from. If reporting itself keeps failing, the DB is struggling —
// stop adding load for a while.
const BREAKER_FAILURE_THRESHOLD = 3;
const BREAKER_WINDOW_MS = 60_000;
const BREAKER_OPEN_MS = 5 * 60_000;
let reportFailures: number[] = [];
let breakerOpenUntil = 0;

function breakerOpen(now = Date.now()): boolean {
  return now < breakerOpenUntil;
}

function recordReportFailure(now = Date.now()) {
  reportFailures = reportFailures.filter((t) => now - t < BREAKER_WINDOW_MS);
  reportFailures.push(now);
  if (reportFailures.length >= BREAKER_FAILURE_THRESHOLD) {
    breakerOpenUntil = now + BREAKER_OPEN_MS;
    reportFailures = [];
    console.warn("[error-reporter] circuit open; pausing reports for 5 minutes");
  }
}

/** True when the report describes backend overload (timeout/abort/network/5xx). */
function describesBackendUnavailable(p: ReportPayload): boolean {
  const status = p.context?.status;
  return isBackendUnavailableError({
    message: p.message,
    status: typeof status === "number" ? status : undefined,
  });
}

export function __resetErrorReporterForTests() {
  recent.clear();
  reportFailures = [];
  breakerOpenUntil = 0;
}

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

/**
 * Mirror of the public endpoint's per-field caps (api.public.log-error.ts).
 * Capping HERE keeps an oversized-but-useful report ingestible: the endpoint
 * rejects only malformed payloads, so an unbounded context sent by this
 * client used to waste the whole report (useful signal lost with the noise).
 * Objects and arrays are flattened to a marker — the endpoint skips them
 * server-side too, and a multi-KB nested blob is not worth shipping.
 */
export function capContextForTransport(
  context: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(context ?? {})) {
    if (v === null || v === undefined) continue;
    if (typeof v === "object") {
      out[k] = "[object]";
      continue;
    }
    if (typeof v === "string" && v.length > 500) {
      out[k] = v.slice(0, 500) + "…";
      continue;
    }
    out[k] = v;
  }
  return out;
}

async function postFallback(
  p: ReportPayload,
  dedupeKey: string,
  hash: string | null,
): Promise<void> {
  try {
    const res = await fetch("/api/public/log-error", {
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
        context: capContextForTransport(p.context),
      }),
    });
    if (!res.ok) recordReportFailure();
  } catch {
    // best-effort only
    recordReportFailure();
  }
}

export async function reportClientError(p: ReportPayload): Promise<void> {
  try {
    // Overload signals are console-only — never write them to the DB.
    if (describesBackendUnavailable(p)) {
      console.warn("[error-reporter] backend unavailable; not reported", {
        source: p.source,
        message: p.message.slice(0, 300),
      });
      return;
    }
    const now = Date.now();
    if (breakerOpen(now)) return;

    const dedupeKey = buildDedupeKey(p.source, p.message, p.stack);
    const last = recent.get(dedupeKey);
    if (last && now - last < DEDUPE_MS) return;
    recent.set(dedupeKey, now);
    if (recent.size > 200) {
      for (const [k, t] of recent) if (now - t >= DEDUPE_MS) recent.delete(k);
    }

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
      _context: {
        ...(capContextForTransport(p.context) as Record<string, unknown>),
        lastServerFnBreadcrumb: breadcrumb,
      } as any,
      _dedupe_key: dedupeKey,
    };
    const { error } = await supabase.rpc("report_client_occurrence", {
      ...args,
      _browser_instance_hash: hash,
    } as any);
    if (error) {
      recordReportFailure();
      // Only fall back to the legacy RPC for non-overload failures (e.g. the
      // new RPC missing); a timeout/5xx means the DB is struggling.
      if (breakerOpen() || isBackendUnavailableError(error)) return;
      const { error: legacyError } = await supabase.rpc("report_client_error", args as any);
      if (legacyError) recordReportFailure();
    }
  } catch (e) {
    try {
      recordReportFailure();
      console.warn("[error-reporter] failed", e);
    } catch {
      // never throw from the reporter
    }
  }
}
