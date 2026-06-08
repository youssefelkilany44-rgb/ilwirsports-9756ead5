/**
 * Thin convenience hook — the canonical way to read the current user id
 * in React components. Always prefer this over `supabase.auth.getUser()`
 * or `supabase.auth.getSession()`, which race the auth-boot hydration on
 * cold load and return stale/null results.
 *
 * Returns `undefined` until auth-boot has resolved, then the user id or
 * `null` when signed out.
 */
import { useAuth } from "@/lib/auth";

export function useUserId(): string | null | undefined {
  const { user, loading } = useAuth();
  if (loading) return undefined;
  return user?.id ?? null;
}

/**
 * `{ user, isReady }` — use to gate React Query with
 * `enabled: isReady && !!user?.id` so queries never fire before the
 * session has hydrated from storage.
 */
export function useAuthReady() {
  const { user, loading } = useAuth();
  return { user, isReady: !loading };
}
