/**
 * Tiny isomorphic redirect tracer with an in-memory audit log AND a
 * hard cap on consecutive redirect hops so loops fail fast.
 *
 * Gated by a debug flag (audit log + console output only):
 *   Server: process.env.DEBUG_AUTH_REDIRECTS === "1"
 *   Client: localStorage.debugAuthRedirects === "1"
 *          OR (globalThis as any).__DEBUG_AUTH_REDIRECTS__ === true
 *
 * Loop detection runs UNCONDITIONALLY (independent of the debug flag)
 * so production never goes into an unbounded redirect loop either. Every
 * call to `traceRedirect()` increments a hop counter; if it crosses
 * MAX_REDIRECT_HOPS without a successful navigation in between, a
 * `RedirectLoopError` is thrown.
 *
 * Successful guard passes (e.g. a valid session) MUST call
 * `notifyNavigationSuccess()` to reset the hop counter.
 */
export interface RedirectAuditEntry {
  ts: string;
  pathname: string;
  source: string;
  target: string;
  ctx?: Record<string, unknown>;
}

const MAX = 200;
export const MAX_REDIRECT_HOPS = 10;

const buffer: RedirectAuditEntry[] = [];
let hopCounter = 0;

export class RedirectLoopError extends Error {
  readonly hops: number;
  readonly recentChain: RedirectAuditEntry[];
  constructor(hops: number, recentChain: RedirectAuditEntry[]) {
    super(
      `Redirect loop detected: ${hops} consecutive redirects without a successful navigation. Recent chain: ${recentChain
        .map((e) => `${e.source}->${e.target}`)
        .join(" | ")}`,
    );
    this.name = "RedirectLoopError";
    this.hops = hops;
    this.recentChain = recentChain;
  }
}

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
  // Loop detection runs regardless of the debug flag.
  hopCounter += 1;
  if (hopCounter > MAX_REDIRECT_HOPS) {
    const recent = buffer.slice(-MAX_REDIRECT_HOPS);
    // Reset so a subsequent caller catches/handles and doesn't keep throwing.
    hopCounter = 0;
    throw new RedirectLoopError(MAX_REDIRECT_HOPS + 1, recent);
  }

  if (!isRedirectTracingOn()) {
    // Still record a minimal entry so loop detection has chain context,
    // but do not allocate console output.
    const pathname =
      typeof window === "undefined"
        ? (ctx?.pathname as string | undefined) ?? "<ssr>"
        : window.location.pathname;
    const minimal: RedirectAuditEntry = {
      ts: new Date().toISOString(),
      pathname,
      source,
      target,
    };
    buffer.push(minimal);
    if (buffer.length > MAX) buffer.shift();
    if (typeof window !== "undefined") {
      (window as any).__authRedirectLog__ = buffer;
    }
    return null;
  }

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

/**
 * Mark that a navigation completed without redirecting. Resets the
 * consecutive-hop counter so future redirects start fresh.
 */
export function notifyNavigationSuccess(): void {
  hopCounter = 0;
}

/** Snapshot of the audit buffer; safe to call from tests. */
export function getRedirectAuditLog(): RedirectAuditEntry[] {
  return buffer.slice();
}

/** Current hop counter — exposed for tests / diagnostics. */
export function getRedirectHopCount(): number {
  return hopCounter;
}

/** Reset between tests. */
export function __resetRedirectAuditLogForTests(): void {
  buffer.length = 0;
  hopCounter = 0;
  if (typeof window !== "undefined") {
    (window as any).__authRedirectLog__ = buffer;
  }
}
