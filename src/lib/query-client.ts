import { QueryCache, QueryClient, MutationCache } from "@tanstack/react-query";
import { isAuthLapsed, markAuthLapse } from "./auth-lapse";

// Shape of the external error fields we inspect; never assume a valid HTTP response.
type ErrorFields = {
  status?: unknown;
  statusCode?: unknown;
  code?: unknown;
  message?: unknown;
  name?: unknown;
  __isAuthError?: unknown;
  response?: { status?: unknown };
  cause?: { status?: unknown };
};

export function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as ErrorFields;
  if (typeof Response !== "undefined" && e instanceof Response) return e.status;
  if (typeof e.status === "number") return e.status;
  if (typeof e.statusCode === "number") return e.statusCode;
  if (typeof e.code === "number") return e.code;
  if (typeof Response !== "undefined" && e.response instanceof Response) return e.response.status;
  if (typeof e.response?.status === "number") return e.response.status;
  if (typeof Response !== "undefined" && e.cause instanceof Response) return e.cause.status;
  if (typeof e.cause?.status === "number") return e.cause.status;
  // Some PostgREST errors expose `code` as a string ("401"). Don't confuse
  // with PostgREST sqlstate codes like "PGRST301" (those go through the
  // dedicated branch in isAuthError).
  if (typeof e.code === "string" && /^\d{3}$/.test(e.code)) return Number(e.code);
  const msg = typeof e.message === "string" ? e.message : "";
  // Match "401", "Status 401", "HTTP 403" — but NOT arbitrary 3-digit numbers
  // inside a longer message (e.g. "Loaded 404 items"). Anchor on a known
  // prefix or a leading boundary plus the word "status"/"http".
  const m =
    /(?:^|\b)(?:status|http|code|http\/\d\.\d)\s*[:= ]?\s*(\d{3})\b/i.exec(msg) ??
    /\b(?:failed|error|errored|rejected|responded|returned)\s+(?:with\s+)?(?:status\s+)?(\d{3})\b/i.exec(
      msg,
    ) ??
    /^\s*(\d{3})\b/.exec(msg);
  return m ? Number(m[1]) : undefined;
}

/** Known Supabase / PostgREST auth-error codes. */
const SUPABASE_AUTH_CODES = new Set([
  "PGRST301", // JWT expired
  "PGRST302", // JWT invalid
  "42501", // insufficient_privilege (RLS denial)
  "invalid_grant",
  "invalid_token",
  "session_not_found",
  "user_not_found",
  "bad_jwt",
]);

export function isAuthError(err: unknown) {
  if (!err) return false;
  const s = extractStatus(err);
  if (s === 401 || s === 403) return true;
  const e = err as ErrorFields;

  // Supabase AuthError / PostgrestError shapes.
  if (e?.__isAuthError === true) return true;
  const name = typeof e?.name === "string" ? e.name : "";
  if (
    name === "AuthApiError" ||
    name === "AuthSessionMissingError" ||
    name === "AuthRetryableFetchError"
  ) {
    return true;
  }
  const code = typeof e?.code === "string" ? e.code : "";
  if (code && SUPABASE_AUTH_CODES.has(code)) return true;

  const msg = (e?.message ?? "").toString().toLowerCase();
  if (!msg) return false;
  // Conservative phrase list — avoid generic words like "expired" that may
  // appear in non-auth errors (e.g. "cache expired").
  if (
    msg.includes("unauthorized") ||
    msg.includes("forbidden") ||
    msg.includes("not authenticated") ||
    msg.includes("auth session missing") ||
    msg.includes("jwt expired") ||
    msg.includes("invalid jwt") ||
    msg.includes("jwt malformed") ||
    msg.includes("invalid refresh token") ||
    msg.includes("refresh token not found")
  ) {
    return true;
  }
  // TanStack Start's server-fn client wraps a thrown `Response` from server
  // middleware into `new Error(String(response))` → message "[object Response]".
  // Treat that as an auth lapse: it almost always means the request went out
  // without a valid Supabase token (session expired or not yet hydrated).
  if (msg.includes("[object response]")) return true;
  return false;
}

// Internal/infra detail (env var names, PostgREST hints, JS error class
// names) must never reach a customer-facing toast — fall back to safe copy.
// Human-readable server copy (e.g. "Sold out in your size") still passes.
const TECHNICAL_MESSAGE =
  /environment variable|SUPABASE_|SERVICE_ROLE|PUBLISHABLE_KEY|Lovable Cloud|PGRST\d|relation "|schema cache|column "|permission denied for|row-level security|apikey|TypeError|ReferenceError|SyntaxError|Cannot read |fetch failed|NetworkError|edge function|upstream|timeout|read failed/i;

export function userMessage(err: unknown, fallback: string) {
  const msg = (err as ErrorFields)?.message;
  if (
    typeof msg === "string" &&
    msg.trim().length > 0 &&
    msg.length < 200 &&
    !/^(\{.*\}|\[.*\])$/.test(msg.trim()) &&
    !TECHNICAL_MESSAGE.test(msg)
  )
    return msg.trim();
  return fallback;
}

export function isServerHiccupError(err: unknown): boolean {
  const status = extractStatus(err);
  const msg = (err as ErrorFields)?.message?.toString().toLowerCase() ?? "";
  return (
    status === 500 || msg.includes("server hiccup") || msg.includes("server function returned 500")
  );
}

const BACKEND_UNAVAILABLE_MESSAGE =
  /timed? ?out|timeout|statement timeout|canceling statement|aborted|aborterror|failed to fetch|fetch failed|networkerror|network error|network request failed|load failed|err_network|econnreset|econnrefused|socket hang up|upstream|service unavailable|bad gateway|gateway time|server hiccup|server function returned 5\d\d/i;

/**
 * True when the failure means the backend is overloaded or unreachable
 * (timeouts, aborts, transport/network failures, any 5xx). Retrying or
 * writing telemetry to the same database during these makes an outage worse.
 */
export function isBackendUnavailableError(err: unknown): boolean {
  if (!err) return false;
  const status = extractStatus(err);
  if (status !== undefined && status >= 500 && status < 600) return true;
  if (status === 408) return true;
  const e = err as ErrorFields;
  const name = typeof e?.name === "string" ? e.name : "";
  if (name === "TimeoutError" || name === "AbortError") return true;
  if (e?.code === "57014") return true; // Postgres query_canceled (statement timeout)
  const msg = typeof e?.message === "string" ? e.message : typeof err === "string" ? err : "";
  if (name === "TypeError" && /fetch|network|load failed/i.test(msg)) return true;
  return BACKEND_UNAVAILABLE_MESSAGE.test(msg);
}

/**
 * Query retry policy: at most ONE retry, and only for errors that are not a
 * sign of backend overload. Never retry auth failures, any 4xx, 5xx,
 * timeouts, aborts, or network errors.
 */
export function serverFnRetry(failureCount: number, error: unknown): boolean {
  if (isAuthError(error) || isAuthLapsed()) return false;
  const status = extractStatus(error);
  if (status !== undefined && status >= 400) return false;
  if (isBackendUnavailableError(error)) return false;
  return failureCount < 1;
}

/** Exponential backoff 2s → 30s cap, with up to 25% jitter (still capped). */
export function serverFnRetryDelay(attemptIndex: number): number {
  const base = Math.min(2_000 * 2 ** attemptIndex, 30_000);
  return Math.min(base + Math.round(base * 0.25 * Math.random()), 30_000);
}

async function toastError(message: string) {
  if (typeof window === "undefined") return;
  try {
    const { toast } = await import("sonner");
    toast.error(message, { id: `request-error:${message}` });
  } catch {
    // ignore
  }
}

/**
 * Wrap a queryFn so 401/403 (auth lapse) resolves to a typed empty fallback
 * instead of throwing. The route's auth guard redirects to /login on its
 * own — this just keeps the UI rendering its safe empty state in the meantime.
 *
 * Three typed forms are provided so callers never need `as ErrorFields`:
 *
 *   // 1. Explicit fallback — T is inferred from `fn`, fallback must match T.
 *   withAuthFallback(() => listClubs(), [])
 *
 *   // 2. Lazy fallback — same, but the empty value is constructed on demand.
 *   withAuthFallback(() => getCart(), () => EMPTY_CART)
 *
 *   // 3. Nullable form — no fallback arg, returns `T | null` on lapse.
 *   withAuthFallback(() => getDeenFeed())
 */
export function withAuthFallback<T>(
  fn: () => Promise<T>,
  fallback: T | (() => T),
): () => Promise<T>;
export function withAuthFallback<T>(fn: () => Promise<T>): () => Promise<T | null>;
export function withAuthFallback<T>(
  fn: () => Promise<T>,
  fallback?: T | (() => T),
): () => Promise<T | null> {
  const hasFallback = arguments.length > 1;
  const resolve = (): T | null => {
    if (!hasFallback) return null;
    return typeof fallback === "function" ? (fallback as () => T)() : (fallback as T);
  };
  return async () => {
    // If we already know auth has lapsed, don't re-fire the protected fn —
    // returning the fallback breaks any retry loop until the guard navigates
    // the user to /login (which clears the lapse on sign-in).
    if (isAuthLapsed()) return resolve();
    try {
      return await fn();
    } catch (err) {
      if (isAuthError(err)) {
        markAuthLapse();
        return resolve();
      }
      throw err;
    }
  };
}

/** Convenience: typed empty-array fallback (no `as ErrorFields` at call sites). */
export function withAuthFallbackArray<T>(
  fn: () => Promise<readonly T[] | T[] | null | undefined>,
): () => Promise<T[]> {
  return async () => {
    if (isAuthLapsed()) return [];
    try {
      const v = await fn();
      // Honor the Promise<T[]> contract at the source. An auth-gated server fn
      // can *resolve* (not reject) with a non-array error payload for guests /
      // lapsed sessions; `?? []` only guards null/undefined, so a stray object
      // used to leak through and crash consumers calling .find()/.map() on it
      // (TestSprite guest Storefront crash). Coerce any non-array to [].
      return Array.isArray(v) ? (v as T[]) : [];
    } catch (err) {
      if (isAuthError(err)) {
        markAuthLapse();
        return [];
      }
      throw err;
    }
  };
}

export function createAppQueryClient(opts?: { onToast?: (msg: string) => void }) {
  let lastMessage = "";
  let lastTime = 0;
  const notify = (message: string) => {
    if (message === lastMessage && Date.now() - lastTime < 5000) return;
    lastMessage = message;
    lastTime = Date.now();
    if (opts?.onToast) opts.onToast(message);
    else void toastError(message);
  };
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // P0-1 / P0-3 / P0-4 (spec 021 §4): a query that opts into
        // `errorHandledLocally` has ALREADY rendered its own user-facing state
        // — "Receipt not found", "Sign in to buy", the zero-total free claim
        // rail. Reporting those here is what kept `Order not found`,
        // `QUOTE_SIGN_IN_REQUIRED` and `QUOTE_ZERO_TOTAL_USE_FREE_CLAIM`
        // growing in the live client_errors log (14 / 28 / 21 occurrences, last
        // seen 2026-10-19..20) long after the UI stopped showing them. No user
        // ever sees an error for these, so they are not production incidents.
        //
        // Everything else is still logged: the whole point of the query logger
        // is that a query failing while the UI silently serves cached data
        // remains diagnosable, and that behaviour is unchanged.
        const handledLocally = query.meta?.errorHandledLocally === true;
        if (!handledLocally) {
          void import("./query-logger")
            .then(({ logQueryError }) =>
              logQueryError(query.queryKey, error, { source: "query-cache" }),
            )
            .catch(() => {});
        }
        if (isAuthError(error)) {
          // Set the global lapse flag so other queries short-circuit instead
          // of hammering the server while the auth guard navigates to /login.
          markAuthLapse();
          return;
        }
        if (query.state.data !== undefined) return;
        if (handledLocally || query.meta?.errorToastHandledLocally === true) return;
        notify(userMessage(error, "Couldn't load. Tap retry to try again."));
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (isAuthError(error)) {
          // Mark lapse so the root listener navigates to /login (after
          // attempting a single silent session refresh) and short-circuits
          // any in-flight queries. Toast + custom onError still run.
          markAuthLapse();
          if (!mutation.options.onError) notify("Please sign in to continue.");
          return;
        }
        // P0 (audit 8.1): every unhandled mutation error gets a user-visible
        // toast AND a structured report so offline/network failures don't
        // leave silent broken UIs. Custom onError still wins for the toast.
        // Overload/network failures are console-only: writing a report to the
        // same struggling database would amplify the outage.
        if (isBackendUnavailableError(error)) {
          console.warn("[mutation-error] backend unavailable; not reported", {
            mutationKey: mutation.options.mutationKey ?? null,
            message: error instanceof Error ? error.message : String(error),
          });
        } else {
          void import("./error-reporter")
            .then(({ reportClientError }) =>
              reportClientError({
                source: "mutation",
                message: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? (error.stack ?? null) : null,
                context: { mutationKey: mutation.options.mutationKey ?? null },
              }),
            )
            .catch(() => {});
        }
        if (mutation.options.onError) return;
        notify(userMessage(error, "Action failed. Please try again."));
      },
    }),
    defaultOptions: {
      queries: {
        retry: serverFnRetry,
        // Single retry (see serverFnRetry) after 2s–2.5s; the helper's
        // backoff is 2s, 4s, 8s … capped at 30s with jitter.
        retryDelay: serverFnRetryDelay,
        // Offline-first: keep firing even when the browser reports offline so
        // queued queries resolve from cache / resume on reconnect instead of
        // sitting in `paused` forever and painting blank screens.
        networkMode: "always",
        // Sports app: data changes frequently but tab-switching shouldn't
        // re-spin. Fresh for 2 min, kept in memory for 30 min.
        staleTime: 2 * 60_000,
        gcTime: 30 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        // Refetch on mount ONLY when the cached data is stale (invalidated by a
        // mutation, or older than staleTime). `false` here (until 2026-10-11)
        // meant a mutation on one screen left the next screen on the old cache
        // forever: invalidateQueries only refetches ACTIVE queries, so "added to
        // bag" → empty /cart. Fresh data still does not re-spin on tab switches
        // (staleTime). Pinned by src/test/stale-after-mutation-refetch.test.tsx.
        refetchOnMount: true,
        placeholderData: (prev: unknown) => prev,
        // Auth lapses (401/403) should NEVER propagate to React error
        // boundaries — that's what triggers the catastrophic SSR error-page
        // HTML. Components keep `data: undefined` and render their normal
        // empty/loading state until the auth guard redirects to /login.
        throwOnError: (error) => !isAuthError(error),
      },
      mutations: {
        retry: (failureCount, error) => {
          const s = extractStatus(error);
          if (s && s >= 400 && s < 500 && s !== 408 && s !== 429) return false;
          return failureCount < 1;
        },
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30_000),
        networkMode: "always",
        // A failed mutation (save, publish, join …) is an ACTION error, not a
        // render error: the MutationCache above always toasts + reports it,
        // and callers get the rejection from mutateAsync. Escalating it to
        // the route error boundary replaced whole admin/store pages with
        // "Something went wrong" on an ordinary validation refusal (Phase D
        // D-03). Never throw mutation errors into render.
        throwOnError: false,
      },
    },
  });
}
