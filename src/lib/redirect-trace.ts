/**
 * Tiny isomorphic redirect tracer with an in-memory audit log.
 *
 * Gated by a debug flag so it's a no-op in normal runs:
 *   Server (SSR / server fn): process.env.DEBUG_AUTH_REDIRECTS === "1"
 *   Client: localStorage.debugAuthRedirects === "1"
 *          OR (globalThis as any).__DEBUG_AUTH_REDIRECTS__ === true
 *
 * Every traced call appends a structured entry
 *   { ts, pathname, source, target, ctx? }
 * to a ring buffer (last 200 entries) and prints a single line to the
 * active console:
 *   [redirect] <iso-ts> <pathname> source=<src> -> target=<tgt> {ctx}
 *
 * The buffer is exposed on the browser as `window.__authRedirectLog__`
 * so Playwright can snapshot the chain via page.evaluate().
 */
export interface RedirectAuditEntry {
  ts: string;
  pathname: string;
  source: string;
  target: string;
  ctx?: Record<string, unknown>;
}

const MAX = 200;
const buffer: RedirectAuditEntry[] = [];

export function isRedirectTracingOn(): boolean {
  if (typeof window === "undefined") {
    try {
      return process.env.DEBUG_AUTH_REDIRECTS === "1";
    } catch {
      return false;
    }
  }
  try {
    if ((globalThis as any).__DEBUG_AUTH_REDIRECTS__ === true) return true;
    return window.localStorage?.getItem("debugAuthRedirects") === "1";
  } catch {
    return false;
  }
}

export function traceRedirect(
  source: string,
  target: string,
  ctx?: Record<string, unknown>,
): RedirectAuditEntry | null {
  if (!isRedirectTracingOn()) return null;
  const pathname =
    typeof window === "undefined"
      ? (ctx?.pathname as string | undefined) ?? "<ssr>"
      : window.location.pathname;
  const entry: RedirectAuditEntry = {
    ts: new Date().toISOString(),
    pathname,
    source,
    target,
    ...(ctx ? { ctx } : {}),
  };
  buffer.push(entry);
  if (buffer.length > MAX) buffer.shift();

  // Expose on window so Playwright can read it.
  if (typeof window !== "undefined") {
    (window as any).__authRedirectLog__ = buffer;
  }

  const extra = ctx ? ` ${JSON.stringify(ctx)}` : "";
  // eslint-disable-next-line no-console
  console.log(
    `[redirect] ${entry.ts} ${pathname} source=${source} -> target=${target}${extra}`,
  );
  return entry;
}

/** Snapshot of the audit buffer; safe to call from tests. */
export function getRedirectAuditLog(): RedirectAuditEntry[] {
  return buffer.slice();
}

/** Reset between tests. */
export function __resetRedirectAuditLogForTests(): void {
  buffer.length = 0;
  if (typeof window !== "undefined") {
    (window as any).__authRedirectLog__ = buffer;
  }
}
