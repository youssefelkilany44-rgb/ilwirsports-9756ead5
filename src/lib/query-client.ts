import { QueryCache, QueryClient, MutationCache } from "@tanstack/react-query";
import { isAuthLapsed, markAuthLapse } from "./auth-lapse";

export function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as any;
  if (typeof Response !== "undefined" && e instanceof Response) return e.status;
  if (typeof e.status === "number") return e.status;
  if (typeof e.statusCode === "number") return e.statusCode;
  if (typeof Response !== "undefined" && e.response instanceof Response) return e.response.status;
  if (typeof e.response?.status === "number") return e.response.status;
  if (typeof Response !== "undefined" && e.cause instanceof Response) return e.cause.status;
  if (typeof e.cause?.status === "number") return e.cause.status;
  const msg = typeof e.message === "string" ? e.message : "";
  const m = /\b(\d{3})\b/.exec(msg);
  return m ? Number(m[1]) : undefined;
}

export function isAuthError(err: unknown) {
  const s = extractStatus(err);
  if (s === 401 || s === 403) return true;
  const msg = (err as any)?.message?.toLowerCase?.() ?? "";
  if (msg.includes("unauthorized") || msg.includes("not authenticated")) return true;
  // TanStack Start's server-fn client wraps a thrown `Response` from server
  // middleware into `new Error(String(response))` → message "[object Response]".
  // Treat that as an auth lapse: it almost always means the request went out
  // without a valid Supabase token (session expired or not yet hydrated).
  if (msg.includes("[object response]")) return true;
  return false;
}

export function userMessage(err: unknown, fallback: string) {
  const msg = (err as any)?.message;
  if (typeof msg === "string" && msg.length > 0 && msg.length < 200) return msg;
  return fallback;
}

async function toastError(message: string) {
  if (typeof window === "undefined") return;
  try {
    const { toast } = await import("sonner");
    toast.error(message);
  } catch {
    // ignore
  }
}

/**
 * Wrap a queryFn so 401/403 (auth lapse) resolves to a typed empty fallback
 * instead of throwing. The route's auth guard redirects to /login on its
 * own — this just keeps the UI rendering its safe empty state in the meantime.
 *
 * Three typed forms are provided so callers never need `as any`:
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
export function withAuthFallback<T>(
  fn: () => Promise<T>,
): () => Promise<T | null>;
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

/** Convenience: typed empty-array fallback (no `as any` at call sites). */
export function withAuthFallbackArray<T>(
  fn: () => Promise<readonly T[] | T[] | null | undefined>,
): () => Promise<T[]> {
  return async () => {
    if (isAuthLapsed()) return [];
    try {
      const v = await fn();
      return (v ?? []) as T[];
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
  const notify = opts?.onToast ?? ((m: string) => void toastError(m));
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // Always log structured query errors so production crashes are
        // diagnosable, even when the UI silently falls back to cached data.
        void import("./query-logger").then(({ logQueryError }) =>
          logQueryError(query.queryKey, error, { source: "query-cache" }),
        );
        if (isAuthError(error)) {
          // Set the global lapse flag so other queries short-circuit instead
          // of hammering the server while the auth guard navigates to /login.
          markAuthLapse();
          return;
        }
        if (query.state.data !== undefined) return;
        notify(userMessage(error, "Couldn't load. Tap retry to try again."));
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (mutation.options.onError) return;
        if (isAuthError(error)) {
          notify("Please sign in to continue.");
          return;
        }
        notify(userMessage(error, "Action failed. Please try again."));
      },
    }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          // Hard stop on auth lapse — never retry 401/403 anywhere in the app.
          if (isAuthError(error) || isAuthLapsed()) return false;
          const s = extractStatus(error);
          if (s && s >= 400 && s < 500) return false;
          return failureCount < 2;
        },
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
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
          if (s && s >= 400 && s < 500) return false;
          return failureCount < 1;
        },
        retryDelay: 1000,
        throwOnError: (error) => !isAuthError(error),
      },
    },
  });
}
