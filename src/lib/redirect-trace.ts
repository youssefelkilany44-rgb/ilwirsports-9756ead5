/**
 * Tiny isomorphic redirect tracer.
 *
 * Gated by a debug flag so it's a no-op in normal runs:
 *   Server (SSR / server fn): process.env.DEBUG_AUTH_REDIRECTS === "1"
 *   Client: localStorage.debugAuthRedirects === "1"
 *          OR (globalThis as any).__DEBUG_AUTH_REDIRECTS__ === true
 *
 * Playwright runs flip the flag via env (forwarded into the dev server)
 * AND via an init script (localStorage), so every navigation prints a
 * "[redirect] <pathname> source=<src> -> target=<tgt>" line that lands
 * in both server stdout and the page console — making the redirect
 * chain visible in test logs.
 */
export function isRedirectTracingOn(): boolean {
  // Server
  if (typeof window === "undefined") {
    try {
      return process.env.DEBUG_AUTH_REDIRECTS === "1";
    } catch {
      return false;
    }
  }
  // Client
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
): void {
  if (!isRedirectTracingOn()) return;
  const pathname =
    typeof window === "undefined"
      ? (ctx?.pathname as string | undefined) ?? "<ssr>"
      : window.location.pathname;
  const extra = ctx ? ` ${JSON.stringify(ctx)}` : "";
  // eslint-disable-next-line no-console
  console.log(
    `[redirect] ${pathname} source=${source} -> target=${target}${extra}`,
  );
}
