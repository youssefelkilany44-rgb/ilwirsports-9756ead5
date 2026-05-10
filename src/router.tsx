import { QueryCache, QueryClient, MutationCache } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const e = err as any;
  return (
    e.status ??
    e.statusCode ??
    e.response?.status ??
    (typeof e.message === "string" && /\b(\d{3})\b/.exec(e.message)?.[1]
      ? Number(/\b(\d{3})\b/.exec(e.message)![1])
      : undefined)
  );
}

function isAuthError(err: unknown) {
  const s = extractStatus(err);
  if (s === 401 || s === 403) return true;
  const msg = (err as any)?.message?.toLowerCase?.() ?? "";
  return msg.includes("unauthorized") || msg.includes("not authenticated");
}

function userMessage(err: unknown, fallback: string) {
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

export const getRouter = () => {
  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // Silence background refetches; only notify on initial / user-visible loads.
        if (query.state.data !== undefined) return;
        if (isAuthError(error)) return; // route guards handle redirect
        void toastError(userMessage(error, "Couldn't load. Tap retry to try again."));
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        // If the mutation defines its own onError, let it handle messaging.
        if (mutation.options.onError) return;
        if (isAuthError(error)) {
          void toastError("Please sign in to continue.");
          return;
        }
        void toastError(userMessage(error, "Action failed. Please try again."));
      },
    }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => {
          const s = extractStatus(error);
          // Don't retry on client errors (auth, validation, not-found)
          if (s && s >= 400 && s < 500) return false;
          return failureCount < 2;
        },
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
        staleTime: 30_000,
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: (failureCount, error) => {
          const s = extractStatus(error);
          if (s && s >= 400 && s < 500) return false;
          // Retry once on network/5xx errors
          return failureCount < 1;
        },
        retryDelay: 1000,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
