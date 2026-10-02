/**
 * Bound how long a route loader / beforeLoad waits on a data promise.
 *
 * During a database overload (statement timeouts, PostgREST schema-cache
 * failures) an SSR loader that awaits a server function can hang until the
 * Cloudflare worker cancels the whole request — the visitor sees a page that
 * never loads. `withDeadline` resolves with `fallback` once `ms` elapses so
 * the route renders its normal degraded/empty state and client queries take
 * over after hydration.
 *
 * - Never throws on timeout (logs one console.warn with `label`).
 * - A rejection of `p` before the deadline propagates unchanged, so existing
 *   try/catch handling in the caller keeps working.
 * - The timer is always cleared, so a fast result leaves nothing pending.
 */
export function withDeadline<T, F = T>(
  p: Promise<T>,
  ms: number,
  fallback: F,
  label: string,
): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<F>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[ssr-deadline] ${label} exceeded ${ms}ms — serving fallback`);
      resolve(fallback);
    }, ms);
  });
  // A late rejection after the deadline must not surface as unhandled.
  p.catch(() => {});
  return Promise.race<T | F>([p, deadline]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/** Default SSR budget for public route loaders (below the edge cancel window). */
export const SSR_LOADER_DEADLINE_MS = 5_000;
