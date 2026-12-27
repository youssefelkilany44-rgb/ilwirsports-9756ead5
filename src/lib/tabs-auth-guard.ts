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
    pathname === "/match-centre" ||
    pathname.startsWith("/sessions/") ||
    pathname === "/clubs" ||
    // The Profile tab is a destination, not a wall: a signed-out visitor who
    // taps it sees the tab’s own sign-in prompt with the bottom nav still
    // usable, instead of being bounced to /login with no way back.
    pathname === "/profile" ||
    // FR-016-33: guests see the public library + FAQ; worship data stays
    // behind getDeenFeed (auth) and never renders for them.
    pathname === "/deen"
  );
}

/**
 * Commerce browse surfaces: the paths where a signed-in account whose profile
 * is not complete must still be able to look at a product and start buying it.
 *
 * A reel, a bio link or a referral signup lands someone straight on a product,
 * and a six-step identity flow in front of that is a closed door. These paths
 * are therefore exempt from the onboarding redirect in the tabs layout, which
 * shows an onboarding invitation on them instead.
 *
 * A new commerce route under the tabs layout belongs here.
 */
export function isCommerceBrowsePath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (
    path === "/store" ||
    path.startsWith("/store/") ||
    path.startsWith("/product/") ||
    path === "/collection" ||
    path.startsWith("/collection/") ||
    path === "/collections" ||
    path.startsWith("/collections/") ||
    path === "/cart" ||
    path.startsWith("/cart/") ||
    path === "/checkout" ||
    path.startsWith("/checkout/")
  );
}

/**
 * Browse-without-onboarding surfaces: the paths a signed-in account whose
 * profile is not complete can still look at. They are exempt from the
 * onboarding redirect in the tabs layout, which shows an onboarding
 * invitation on them instead of a gate.
 *
 * Commerce belongs here because a reel, a bio link or a referral signup lands
 * someone straight on a product. Sessions belong here for the same reason:
 * /play is the doorway that sends visitors to the session list, and a doorway
 * whose button drops a visitor into a six-step profile flow is a closed door.
 */
export function isBrowseWithoutOnboardingPath(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return (
    isCommerceBrowsePath(path) ||
    path === "/sessions" ||
    path === "/match-centre" ||
    path.startsWith("/sessions/") ||
    // The account page is the one place a half-finished profile can still
    // reach its own settings and sign out. Gating it dropped a signed-in
    // member into a six-step flow with no exit.
    path === "/profile" ||
    path.startsWith("/settings")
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
