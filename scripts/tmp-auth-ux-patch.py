import sys
from pathlib import Path

def patch(path: str, old: str, new: str) -> None:
    p = Path(path)
    text = p.read_text(encoding="utf-8")
    count = text.count(old)
    if count != 1:
        print(f"FAILED {path}: expected 1 match, found {count}")
        print("SNIPPET:", old[:180].replace(chr(10), "\\n"))
        sys.exit(1)
    p.write_text(text.replace(old, new, 1), encoding="utf-8")
    print(f"patched {path}")

# 1) Profile tab is public
patch(
    "src/lib/tabs-auth-guard.ts",
    '    pathname.startsWith("/sessions/") ||\n    pathname === "/clubs" ||\n    // FR-016-33: guests see the public library + FAQ; worship data stays\n',
    '    pathname.startsWith("/sessions/") ||\n    pathname === "/clubs" ||\n    // The Profile tab is a destination, not a wall: a signed-out visitor who\n    // taps it sees the tab\u2019s own sign-in prompt with the bottom nav still\n    // usable, instead of being bounced to /login with no way back.\n    pathname === "/profile" ||\n    // FR-016-33: guests see the public library + FAQ; worship data stays\n',
)

# 2) Guard gets an internal href and keeps the redirect target
patch(
    "src/routes/_tabs.tsx",
    '''  beforeLoad: async ({ location }) => {
    const result = await evaluateTabsAuthGuard({
      pathname: location.pathname,
      href: location.href,
      authBoot,
    });
    if (!result.allow) {
      const target =
        sanitizeLoginRedirect(result.search?.redirect ?? location.href) ??
        sanitizeLoginRedirect(location.href) ??
        "/";
''',
    '''  beforeLoad: async ({ location }) => {
    // Always hand the guard an internal path (never a full URL): the redirect
    // target becomes /login?redirect=... and must pass the same-origin
    // allowlist, so a full href would silently degrade the return trip to "/".
    const internalHref = buildInternalTarget(
      location.pathname,
      location.searchStr,
      location.hash,
    );
    const result = await evaluateTabsAuthGuard({
      pathname: location.pathname,
      href: internalHref,
      authBoot,
    });
    if (!result.allow) {
      const target =
        sanitizeLoginRedirect(result.search?.redirect ?? internalHref) ??
        sanitizeLoginRedirect(internalHref) ??
        "/";
''',
)

# 3) Login page: back-home link + redirect context
patch(
    "src/routes/login.tsx",
    '''  Clock,
  ArrowRight,
} from "lucide-react";
''',
    '''  Clock,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
''',
)
patch(
    "src/routes/login.tsx",
    '''        ))}
      </div>

      <VerificationBanner
''',
    '''        ))}
      </div>

      {search.redirect && search.redirect !== "/" ? (
        <p
          data-testid="login-redirect-context"
          className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/5 px-4 py-2.5 text-center text-[12px] leading-relaxed text-pearl"
        >
          Sign in to continue \u2014 you&apos;ll go straight back to the page you opened.
        </p>
      ) : null}

      <VerificationBanner
''',
)
patch(
    "src/routes/login.tsx",
    '''          </button>
        </div>
      }
    >
      {/* role=tab buttons require a role=tablist parent (axe
''',
    '''          </button>
          <Link
            to="/"
            data-testid="login-back-home"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-[0.25em] text-mist transition-colors hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to ILWIR
          </Link>
        </div>
      }
    >
      {/* role=tab buttons require a role=tablist parent (axe
''',
)

# 4) Settings: robust sign-out + redirect back to settings
try:
    patch(
        "src/routes/settings.tsx",
        '''import { requireAuthClient } from "@/lib/require-auth-client";
''',
        '''import { requireAuthClient } from "@/lib/require-auth-client";
import { buildInternalTarget } from "@/lib/redirect-allowlist";
import { signOutClient } from "@/lib/auth-signout";
''',
    )
    patch(
        "src/routes/settings.tsx",
        '''import { supabase } from "@/integrations/supabase/client";
''',
        '''''',
    )
    patch(
        "src/routes/settings.tsx",
        '''export const Route = createFileRoute("/settings")({
  beforeLoad: () => requireAuthClient(),
''',
        '''export const Route = createFileRoute("/settings")({
  beforeLoad: ({ location }) =>
    requireAuthClient({
      from: buildInternalTarget(location.pathname, location.searchStr, location.hash),
    }),
''',
    )
    patch(
        "src/routes/settings.tsx",
        '''  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      toast.success(t("settings.signOut"));
    } catch {
      // Expired/missing session \u2013 proceed to /login silently.
    }
    navigate({ to: "/login" });
  };
''',
        '''  const signOut = async () => {
    await signOutClient();
    toast.success(t("settings.signOut"));
    // replace: Back must not bounce through a protected page into /login again
    navigate({ to: "/login", replace: true });
  };
''',
    )
except SystemExit:
    raise

# 5) Profile page
patch(
    "src/routes/_tabs.profile.tsx",
    '''import {
  Settings,
  Award,
''',
    '''import {
  Settings,
  LogIn,
  Award,
''',
)
patch(
    "src/routes/_tabs.profile.tsx",
    '''import { useAuth } from "@/lib/auth";
''',
    '''import { useAuth } from "@/lib/auth";
import { signOutClient } from "@/lib/auth-signout";
''',
)
patch(
    "src/routes/_tabs.profile.tsx",
    '''  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Expired/missing session \u2013 treat as already signed out.
    }
    navigate({ to: "/login" });
  };
''',
    '''  const signOut = async () => {
    await signOutClient();
    // replace: Back must not bounce through /profile into the guard again
    navigate({ to: "/login", replace: true });
  };
''',
)

OLD_SIGNED_OUT = '''  if (identityState !== "ready") {
    return (
      <div
        className="pb-[calc(env(safe-area-inset-bottom)+6rem)]"
        suppressHydrationWarning
        data-testid="profile-identity-pending"
        role="status"
        aria-busy="true"
        aria-label={t("profile.identity.loading")}
      >
        <div className="px-5 pt-5">
          <div className="h-11 w-40 animate-pulse rounded-2xl bg-card/60 motion-reduce:animate-none" />
        </div>
        <section className="relative px-5 pt-4">
          <div className="relative overflow-hidden rounded-[28px] border border-border/70 bg-card/70 p-5">
            <div className="flex items-center gap-3">
              <div className="h-20 w-20 animate-pulse rounded-full bg-card/60 motion-reduce:animate-none" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-6 w-2/3 animate-pulse rounded-lg bg-card/60 motion-reduce:animate-none" />
                <div className="h-3 w-1/3 animate-pulse rounded-lg bg-card/40 motion-reduce:animate-none" />
                <div className="h-5 w-1/4 animate-pulse rounded-full bg-card/40 motion-reduce:animate-none" />
              </div>
            </div>
            <div className="mt-5 h-3 w-full animate-pulse rounded-full bg-card/40 motion-reduce:animate-none" />
          </div>
        </section>
        {identityState === "signed-out" && (
          <div className="mx-5 mt-4 rounded-2xl border border-emerald-core/25 bg-card/60 p-5 text-center">
            <p className="font-display text-base font-bold text-pearl">
              {t("profile.identity.signInTitle")}
            </p>
            <p className="mx-auto mt-1.5 max-w-xs text-[12px] leading-snug text-mist">
              {t("profile.identity.signInBody")}
            </p>
            <Link
              to="/login"
              className="mt-4 inline-flex items-center justify-center rounded-full border border-emerald-glow/40 bg-emerald-core/15 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/25"
            >
              {t("profile.identity.signInCta")}
            </Link>
          </div>
        )}
      </div>
    );
  }
'''

NEW_SIGNED_OUT = '''  if (identityState === "signed-out") {
    return (
      <div
        className="pb-[calc(env(safe-area-inset-bottom)+6rem)] px-5 pt-6"
        suppressHydrationWarning
        data-testid="profile-signed-out"
      >
        <header className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl border border-gold/40 bg-onyx p-1.5">
            <img
              src={ilwirLogo}
              alt={t("tabs.profile.logoAlt")}
              width={40}
              height={40}
              loading="eager"
              decoding="async"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.32em] text-gold">
              {t("tabs.profile.logoAlt")}
            </p>
            <h1 className="font-display text-base font-black uppercase tracking-[0.18em] text-pearl">
              {t("profile.identity.title")}
            </h1>
          </div>
        </header>
        <section className="mt-6 rounded-[28px] border border-emerald-core/25 bg-card/70 p-6 text-center shadow-depth-2">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-emerald-core/30 bg-emerald-core/10 text-emerald-glow">
            <LogIn className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-pearl">
            {t("profile.identity.signInTitle")}
          </h2>
          <p className="mx-auto mt-2 max-w-xs text-[13px] leading-snug text-mist">
            {t("profile.identity.signInBody")}
          </p>
          <Link
            to="/login"
            search={{ redirect: "/profile" } as never}
            data-testid="profile-signed-out-signin"
            className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-gradient-emerald px-6 py-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition-transform active:scale-[0.98]"
          >
            {t("profile.identity.signInCta")}
          </Link>
        </section>
      </div>
    );
  }

  if (identityState !== "ready") {
    return (
      <div
        className="pb-[calc(env(safe-area-inset-bottom)+6rem)]"
        suppressHydrationWarning
        data-testid="profile-identity-pending"
        role="status"
        aria-busy="true"
        aria-label={t("profile.identity.loading")}
      >
        <div className="px-5 pt-5">
          <div className="h-11 w-40 animate-pulse rounded-2xl bg-card/60 motion-reduce:animate-none" />
        </div>
        <section className="relative px-5 pt-4">
          <div className="relative overflow-hidden rounded-[28px] border border-border/70 bg-card/70 p-5">
            <div className="flex items-center gap-3">
              <div className="h-20 w-20 animate-pulse rounded-full bg-card/60 motion-reduce:animate-none" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-6 w-2/3 animate-pulse rounded-lg bg-card/60 motion-reduce:animate-none" />
                <div className="h-3 w-1/3 animate-pulse rounded-lg bg-card/40 motion-reduce:animate-none" />
                <div className="h-5 w-1/4 animate-pulse rounded-full bg-card/40 motion-reduce:animate-none" />
              </div>
            </div>
            <div className="mt-5 h-3 w-full animate-pulse rounded-full bg-card/40 motion-reduce:animate-none" />
          </div>
        </section>
      </div>
    );
  }
'''

patch("src/routes/_tabs.profile.tsx", OLD_SIGNED_OUT, NEW_SIGNED_OUT)

patch(
    "src/routes/_tabs.profile.tsx",
    '''      <section
        id="rewards-section"
        className="mx-5 mt-6 divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-elegant scroll-mt-24"
      >
        {[
''',
    '''      <section
        id="rewards-section"
        className="mx-5 mt-6 divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-elegant scroll-mt-24"
      >
        <button
          type="button"
          onClick={() => void signOut()}
          data-testid="profile-quick-signout"
          className="flex w-full items-center gap-3 px-4 py-4 text-left"
        >
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500/10">
            <LogOut className="h-4 w-4 text-rose-300" />
          </div>
          <div className="flex-1">
            <p className="font-display text-sm font-semibold text-pearl">
              {t("profile.action.signOut")}
            </p>
            <p className="truncate text-[11px] text-mist">
              {t("settings.signedInAs")} {user?.email ?? ""}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-mist" />
        </button>
        {[
''',
)

# 6) TopBar sign-in entry point for guests
patch(
    "src/components/layout/TopBar.tsx",
    '''import { useAuth } from "@/lib/auth";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
''',
    '''import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useUnreadNotifications } from "@/hooks/use-unread-notifications";
''',
)
patch(
    "src/components/layout/TopBar.tsx",
    '''export function TopBar() {
  const { barakah, toggleBarakah } = useApp();
  const { user } = useAuth();
''',
    '''export function TopBar() {
  const { barakah, toggleBarakah } = useApp();
  const { user, authConfirmed } = useAuth();
  const { t } = useI18n();
''',
)
patch(
    "src/components/layout/TopBar.tsx",
    '''      {/* Command rail: grouped Lens/Pro/Barakah + polished bell */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1 rounded-full border border-border/60 bg-card/40 px-1 py-1 sm:gap-1.5 sm:px-1.5">
''',
    '''      {/* Command rail: grouped Lens/Pro/Barakah + polished bell */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        {authConfirmed && !user && (
          <Link
            to="/login"
            data-testid="topbar-sign-in"
            className="inline-flex min-h-[44px] items-center rounded-full border border-emerald-core/50 bg-emerald-core/15 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-glow transition-colors hover:bg-emerald-core/25"
          >
            {t("common.signIn")}
          </Link>
        )}
        <div className="flex items-center gap-1 rounded-full border border-border/60 bg-card/40 px-1 py-1 sm:gap-1.5 sm:px-1.5">
''',
)
patch(
    "src/components/layout/TopBar.tsx",
    '''        <motion.div tabIndex={-1} whileTap={tap} transition={transitions.spring}>
          <Link
            to="/notifications"
''',
    '''        {authConfirmed && !user ? null : (
        <motion.div tabIndex={-1} whileTap={tap} transition={transitions.spring}>
          <Link
            to="/notifications"
''',
)
patch(
    "src/components/layout/TopBar.tsx",
    '''          </Link>
        </motion.div>
      </div>
    </header>
''',
    '''          </Link>
        </motion.div>
        )}
      </div>
    </header>
''',
)

# 7) OAuth callback: a timed-out profile lookup must not pretend "not onboarded"
patch(
    "src/routes/auth.callback.tsx",
    '''      const destination = resolveNextStep({
        redirect: next,
        onboardingComplete: onboarded ?? false,
      });
''',
    '''      const destination = resolveNextStep({
        redirect: next,
        // null (profile lookup timed out) is NOT "not onboarded": the tabs
        // onboarding check owns that decision once the session is live.
        onboardingComplete: onboarded,
      });
''',
)

# 8) New sign-out helper
Path("src/lib/auth-signout.ts").write_text('''import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse } from "@/lib/auth-lapse";
import { resetQueryCacheForSignOut } from "@/lib/query-client-registry";

const AUTH_SNAPSHOT_KEY = "ilwir.auth.snapshot.v1";

/**
 * Sign out from this device, reliably.
 *
 * `supabase.auth.signOut()` talks to the auth server first; when that request
 * fails (offline, expired token, 5xx) the local session could survive, and the
 * old call sites ignored the returned error, navigated to /login \u2014 and the
 * next visit to a protected tab let the stale session back in.
 *
 * So: try the normal global sign-out, then verify the session is really gone
 * and force a local-only sign-out plus token cleanup if it is not. Cached
 * queries from the old account are dropped so a second account in the same
 * tab can never be painted with the first account\u2019s data.
 */
export async function signOutClient(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch {
    /* network error \u2014 handled by the local fallback below */
  }
  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session) {
      await supabase.auth.signOut({ scope: "local" });
    }
  } catch {
    /* fall through to the storage sweep */
  }
  try {
    if (typeof window !== "undefined") {
      const storage = window.localStorage;
      const stale: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (
          key &&
          (key === AUTH_SNAPSHOT_KEY ||
            (key.startsWith("sb-") && key.endsWith("-auth-token")))
        ) {
          stale.push(key);
        }
      }
      for (const key of stale) storage.removeItem(key);
    }
  } catch {
    /* storage denied \u2014 nothing else to clear */
  }
  clearAuthLapse();
  try {
    resetQueryCacheForSignOut();
  } catch {
    /* cache reset is best-effort */
  }
}
''', encoding="utf-8")
print("wrote src/lib/auth-signout.ts")

# 9) Guard tests updated for the public Profile tab
Path("src/test/tabs-auth-guard.test.ts").write_text('''import { describe, expect, it, vi } from "vitest";
import { evaluateTabsAuthGuard, isPublicTabPath, AuthBootLike } from "@/lib/tabs-auth-guard";

describe("tabs beforeLoad auth guard (D05 / T172)", () => {
  it("path 1 (resolved-signed-in): allows navigation when session resolves during ready()", async () => {
    let hasResolvedUser = false;
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: hasResolvedUser ? { id: "u_123", email: "test@ilwirsports.app" } : null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockImplementation(async () => {
        // Simulate async session resolution
        hasResolvedUser = true;
      }),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(true);
    expect(result.redirectTo).toBeUndefined();
  });

  it("path 2 (resolved-signed-out): redirects to login when ready() resolves with no user", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockResolvedValue(undefined),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
    expect(result.search).toEqual({ redirect: "/chats" });
  });

  it("path 3 (timeout): redirects to login when ready() times out after 900ms bound without session", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn().mockImplementation(async () => {
        // Simulate 900ms timeout boundary expiring with no session
        return new Promise((resolve) => setTimeout(resolve, 5));
      }),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).toHaveBeenCalledTimes(1);
    expect(result.allow).toBe(false);
    expect(result.redirectTo).toBe("/login");
  });

  it("fast path: allows immediately when user is already synchronously known", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: { id: "u_fast" } }),
      hasOptimisticUser: () => true,
      ready: vi.fn(),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    expect(result.allow).toBe(true);
  });

  it("fast path: allows immediately when optimistic user snapshot exists", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => true,
      ready: vi.fn(),
    };

    const result = await evaluateTabsAuthGuard({
      pathname: "/chats",
      href: "/chats",
      authBoot: mockAuthBoot,
      isClient: true,
    });

    expect(mockAuthBoot.ready).not.toHaveBeenCalled();
    expect(result.allow).toBe(true);
  });

  it("public routes: /store, /product/:slug, /sessions, /clubs and /profile pass through without awaiting auth", async () => {
    const mockAuthBoot: AuthBootLike = {
      getState: () => ({ user: null }),
      hasOptimisticUser: () => false,
      ready: vi.fn(),
    };

    for (const [pathname, href] of [
      ["/store", "/store"],
      ["/product/jersey-2026", "/product/jersey-2026"],
      ["/sessions", "/sessions"],
      ["/clubs", "/clubs"],
      ["/profile", "/profile"],
    ] as const) {
      const result = await evaluateTabsAuthGuard({
        pathname,
        href,
        authBoot: mockAuthBoot,
        isClient: true,
      });
      expect(result.allow, pathname).toBe(true);
      expect(mockAuthBoot.ready, pathname).not.toHaveBeenCalled();
    }
    expect(isPublicTabPath("/profile")).toBe(true);
  });
});
''', encoding="utf-8")
print("wrote src/test/tabs-auth-guard.test.ts")

# 10) Static auth UX test
Path("src/test/auth-ux-audit.test.ts").write_text('''// Auth UX audit (27 Dec 2026): the Profile tab is reachable signed out with a
// clear sign-in prompt, /login always has a way back, and sign-out clears the
// session and replaces history so Back cannot bounce into the guard again.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(path, "utf8");

describe("auth UX: profile tab, sign in and sign out discoverability", () => {
  it("profile signed-out state offers a primary sign-in CTA that returns to /profile", () => {
    const profile = source("src/routes/_tabs.profile.tsx");
    expect(profile).toContain('data-testid="profile-signed-out"');
    expect(profile).toContain('search={{ redirect: "/profile" } as never}');
    expect(profile).toContain("signOutClient()");
    expect(profile).toContain('data-testid="profile-quick-signout"');
  });

  it("login page has a back-to-home link and names the redirect it will return to", () => {
    const login = source("src/routes/login.tsx");
    expect(login).toContain('data-testid="login-back-home"');
    expect(login).toContain('data-testid="login-redirect-context"');
  });

  it("top bar shows a Sign in entry point to signed-out visitors", () => {
    const topbar = source("src/components/layout/TopBar.tsx");
    expect(topbar).toContain('data-testid="topbar-sign-in"');
    expect(topbar).toContain("authConfirmed && !user");
  });

  it("sign-out clears the session locally and replaces history", () => {
    const helper = source("src/lib/auth-signout.ts");
    expect(helper).toContain('scope: "local"');
    expect(helper).toContain("ilwir.auth.snapshot.v1");
    expect(source("src/routes/settings.tsx")).toContain('navigate({ to: "/login", replace: true })');
    expect(source("src/routes/_tabs.profile.tsx")).toContain('navigate({ to: "/login", replace: true })');
  });

  it("tabs guard builds an internal redirect target, not a full href", () => {
    const layout = source("src/routes/_tabs.tsx");
    expect(layout).toContain("buildInternalTarget(");
    expect(layout).toContain("href: internalHref");
  });
});
''', encoding="utf-8")
print("wrote src/test/auth-ux-audit.test.ts")

print("ALL PATCHES APPLIED")
