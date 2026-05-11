import { QueryCache, QueryClient, MutationCache } from "@tanstack/react-query";

export function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as any;
  if (typeof e.status === "number") return e.status;
  if (typeof e.statusCode === "number") return e.statusCode;
  if (typeof e.response?.status === "number") return e.response.status;
  const msg = typeof e.message === "string" ? e.message : "";
  const m = /\b(\d{3})\b/.exec(msg);
  return m ? Number(m[1]) : undefined;
}

export function isAuthError(err: unknown) {
  const s = extractStatus(err);
  if (s === 401 || s === 403) return true;
  const msg = (err as any)?.message?.toLowerCase?.() ?? "";
  return msg.includes("unauthorized") || msg.includes("not authenticated");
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
 * instead of throwing. Use for authenticated React Queries so a session lapse
 * never surfaces an error boundary or the SSR error-page HTML — the route's
 * auth guard will redirect to /login on its own.
 */
export function withAuthFallback<T>(
  fn: () => Promise<T>,
  fallback: T | (() => T),
): () => Promise<T> {
  return async () => {
    try {
      return await fn();
    } catch (err) {
      if (isAuthError(err)) {
        return typeof fallback === "function" ? (fallback as () => T)() : fallback;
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
        if (query.state.data !== undefined) return;
        if (isAuthError(error)) return;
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
