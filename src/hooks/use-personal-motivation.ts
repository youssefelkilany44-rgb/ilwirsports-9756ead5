import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { getPersonalMotivation } from "@/lib/personal-motivation.functions";
import { navLog } from "@/lib/nav-log";
import { supabase } from "@/integrations/supabase/client";

export type MotivationSurface =
  | "profile" | "store" | "rewards" | "sessions"
  | "home" | "clubs" | "deen" | "chats" | "tournaments";

export type MotivationErrorKind = "unauthorized" | "network" | "unknown";

export interface MotivationError {
  kind: MotivationErrorKind;
  status: number | null;
  message: string;
}

type MotivationServerError = {
  code?: string;
  message?: string;
};

function errorFromFallback(error: MotivationServerError | undefined): MotivationError | null {
  if (!error) return null;
  const code = error.code ?? "UNKNOWN";
  const isAuth = code === "AUTH_CONTEXT_MISSING" || code === "AUTH_CLAIMS_INVALID";
  return {
    kind: isAuth ? "unauthorized" : "network",
    status: isAuth ? 401 : null,
    message: error.message ?? (isAuth ? "Session is not ready" : "Personal motivation is temporarily unavailable"),
  };
}

/**
 * Best-effort: pull a status code out of whatever the serverFn rejected with.
 * TanStack server functions throw a `Response` for HTTP errors (the
 * `requireSupabaseAuth` middleware throws `new Response('Unauthorized', { status: 401 })`).
 * Plain Errors from network failures or upstream issues come through too.
 */
function classifyError(err: unknown): MotivationError {
  if (err instanceof Response) {
    return {
      kind: err.status === 401 || err.status === 403 ? "unauthorized" : "network",
      status: err.status,
      message: err.statusText || `HTTP ${err.status}`,
    };
  }
  if (err && typeof err === "object") {
    const anyErr = err as { status?: number; message?: string; cause?: unknown };
    if (typeof anyErr.status === "number") {
      return {
        kind: anyErr.status === 401 || anyErr.status === 403 ? "unauthorized" : "network",
        status: anyErr.status,
        message: anyErr.message ?? `HTTP ${anyErr.status}`,
      };
    }
    if (typeof anyErr.message === "string" && /unauthor/i.test(anyErr.message)) {
      return { kind: "unauthorized", status: 401, message: anyErr.message };
    }
    if (typeof anyErr.message === "string") {
      return { kind: "unknown", status: null, message: anyErr.message };
    }
  }
  return { kind: "unknown", status: null, message: String(err) };
}

/**
 * AI-driven personal motivation line for any surface in the ILWIR ecosystem.
 * Cached for 30 minutes per (user, surface) so navigation doesn't re-fire AI.
 *
 * Error contract:
 *  - The query NEVER throws — the screen must never go blank.
 *  - On failure, `data` is `null` and `motivationError` describes the cause
 *    so the UI can render a re-auth prompt for 401 / a neutral fallback for
 *    everything else.
 *  - 401s are NOT auto-retried inside react-query. Instead, the hook watches
 *    `auth.session?.access_token`: the moment a bearer token becomes
 *    available we trigger ONE targeted refetch. This avoids the
 *    spam-401-during-boot loop that originally caused the freeze.
 */
export function usePersonalMotivation(surface: MotivationSurface) {
  const { user, session, loading } = useAuth();
  const fn = useServerFn(getPersonalMotivation);
  const qc = useQueryClient();
  const queryKey = ["personal-motivation", user?.id, surface] as const;
  const lastErrorRef = useRef<MotivationError | null>(null);

  const query = useQuery({
    queryKey,
    // Only fire once we actually have a bearer token. Gating on `user` alone
    // races the session hydration and produces a 401 on every cold load,
    // which Lovable's runtime overlay surfaces as a blank-screen error even
    // though the hook catches it internally.
    enabled: !loading && !!user && !!session?.access_token,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      try {
        const { data: freshUser, error: freshAuthError } = await supabase.auth.getUser();
        if (freshAuthError || !freshUser.user || freshUser.user.id !== user?.id) {
          lastErrorRef.current = {
            kind: "unauthorized",
            status: 401,
            message: freshAuthError?.message ?? "Session is not ready",
          };
          navLog("personal-motivation", "suppressed stale session before server call", {
            surface,
            userId: user?.id ?? null,
            freshUserId: freshUser.user?.id ?? null,
          });
          return null;
        }
        const res = await fn({ data: { surface } });
        lastErrorRef.current = null;
        return res;
      } catch (err) {
        const classified = classifyError(err);
        lastErrorRef.current = classified;
        // Structured client log — grep `[personal-motivation]` in prod.
        navLog("personal-motivation", `suppressed ${classified.kind}`, {
          surface,
          status: classified.status,
          message: classified.message,
          hasAccessToken: !!session?.access_token,
          userId: user?.id ?? null,
        });
        // Resolve to null so react-query keeps `data: null` rather than an
        // error state — components render the fallback / re-auth UI directly
        // from `motivationError`, never from a thrown error.
        return null;
      }
    },
  });

  // Targeted retry: when a 401 happened during boot and an access_token
  // later appears, refetch exactly once for that token. Subsequent token
  // refreshes don't re-trigger unless another 401 happens first.
  const refetchedForTokenRef = useRef<string | null>(null);
  useEffect(() => {
    const token = session?.access_token ?? null;
    if (!token) return;
    if (lastErrorRef.current?.kind !== "unauthorized") return;
    if (refetchedForTokenRef.current === token) return;
    refetchedForTokenRef.current = token;
    navLog("personal-motivation", "auth ready — targeted refetch after 401", {
      surface,
      userId: user?.id ?? null,
    });
    void qc.invalidateQueries({ queryKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.access_token, surface, user?.id]);

  return {
    ...query,
    motivationError:
      errorFromFallback((query.data as { error?: MotivationServerError } | null | undefined)?.error) ??
      (query.data == null ? lastErrorRef.current : null),
  };
}
