/**
 * 026 T046 — one place that knows the app's QueryClient, so sign-out can
 * empty it.
 *
 * `auth-boot.ts` is the single owner of auth side-effects, but it is imported
 * long before a router exists and must not import React Query. `router.tsx`
 * owns the client. This registry is the seam between them: the router
 * registers, auth-boot resets, and neither imports the other.
 *
 * Why the whole cache and not a predicate: after a sign-out every cached
 * entry belongs to the account that just left. A predicate would have to know
 * every key shape in the app — including the ones written next year — and
 * getting it wrong is exactly the leak this task closes.
 */
import type { QueryClient } from "@tanstack/react-query";

let current: QueryClient | null = null;

/** Register the app's client. Pass `null` to unregister (tests, teardown). */
export function registerQueryClient(client: QueryClient | null): void {
  current = client;
}

/**
 * Empty the cache. Called on SIGNED_OUT. Safe when no client is registered,
 * and safe to call more than once.
 */
export function resetQueryCacheForSignOut(): void {
  try {
    current?.clear();
  } catch {
    // A cache that refuses to clear must never break the sign-out path.
  }
}
