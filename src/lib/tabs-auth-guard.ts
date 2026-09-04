export interface AuthBootLike {
  getState: () => { user: unknown };
  hasOptimisticUser: () => boolean;
  ready: () => Promise<void>;
}

export interface TabsAuthGuardResult {
  allow: boolean;
  redirectTo?: string;
  search?: Record<string, string>;
}

/**
 * T172 / D05: Pure auth guard logic for authenticated tab routes.
 * Covers:
 * 1. Synchronous user fast-path (zero latency)
 * 2. Optimistic user snapshot fast-path (zero latency)
 * 3. Public route whitelist (/ , /store , /product/*) (zero latency)
 * 4. Async session recovery: awaits authBoot.ready() (bounded by 900ms in authBoot)
 *    - resolved-signed-in -> allows access
 *    - resolved-signed-out -> redirects to /login?redirect=...
 *    - timeout -> redirects to /login?redirect=...
 */
export async function evaluateTabsAuthGuard({
  pathname,
  href,
  authBoot,
  isClient = typeof window !== "undefined",
}: {
  pathname: string;
  href: string;
  authBoot: AuthBootLike;
  isClient?: boolean;
}): Promise<TabsAuthGuardResult> {
  if (!isClient) return { allow: true };

  // Public tabs — guests from ads/QR/links land straight on store/home with zero auth barrier
  if (pathname === "/" || pathname === "/store" || pathname.startsWith("/product/")) {
    return { allow: true };
  }

  const { user } = authBoot.getState();
  if (user) return { allow: true };
  if (authBoot.hasOptimisticUser()) return { allow: true };

  // Await bounded auth resolution (<=900ms)
  await authBoot.ready();
  const resolvedUser = authBoot.getState().user;
  if (resolvedUser) return { allow: true };
  if (authBoot.hasOptimisticUser()) return { allow: true };

  return {
    allow: false,
    redirectTo: "/login",
    search: { redirect: href },
  };
}
