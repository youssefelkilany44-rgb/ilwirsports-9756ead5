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

export function isPublicTabPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/store" ||
    pathname.startsWith("/product/") ||
    pathname === "/sessions" ||
    pathname.startsWith("/sessions/") ||
    pathname === "/clubs" ||
    // FR-016-33: guests see the public library + FAQ; worship data stays
    // behind getDeenFeed (auth) and never renders for them.
    pathname === "/deen"
  );
}

/**
 * T172 / D05 / S-U03: Pure auth guard logic for tab routes.
 * Covers:
 * 1. Synchronous user fast-path (zero latency)
 * 2. Optimistic user snapshot fast-path (zero latency)
 * 3. Public route whitelist (/ , /store , /product/*, /sessions, /sessions/*) (zero latency)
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

  // Public tabs — guests from ads/QR/links/SEO land straight on store/home/sessions with zero auth barrier
  if (isPublicTabPath(pathname)) {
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
