/**
 * Auth boot — single source of truth for "is the Supabase session ready?".
 *
 * The Supabase client restores the session asynchronously from localStorage.
 * If we render protected routes before that completes we either:
 *  - bounce a signed-in user to /login (visible flash), or
 *  - sit on a skeleton forever when the network/refresh hangs.
 *
 * This module guarantees `ready` resolves within ~2s no matter what,
 * exposes an "optimistic" snapshot of the last-known user so the very
 * first paint after a cold open isn't a skeleton, and emits change
 * events the React layer can subscribe to.
 *
 * Safe to import from both client and server modules — the work only
 * happens in the browser.
 */
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { withTimeout } from "@/lib/timeout";
import { clearAuthLapse, markAuthLapse } from "@/lib/auth-lapse";
import { consumeDeepLink, peekDeepLink } from "@/lib/deferred-deeplink";
import { navLog } from "@/lib/nav-log";

/**
 * Replay any stashed premium deep link after a successful sign-in.
 * Only fires on /auth/* callback pages — /login owns its own ?redirect= flow.
 */
function replayDeferredDeepLinkOnAuth(): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;
  if (!path.startsWith("/auth")) {
    navLog("deeplink", "replay skipped (not /auth/*)", { path, peek: peekDeepLink() });
    return;
  }
  const intent = consumeDeepLink();
  if (!intent?.href) {
    navLog("deeplink", "replay skipped (no intent)");
    return;
  }
  if (path + window.location.search === intent.href) {
    navLog("deeplink", "replay skipped (already at href)", { href: intent.href });
    return;
  }
  navLog("deeplink", "replaying", intent);
  window.location.assign(intent.href);
}



const SNAPSHOT_KEY = "ilwir.auth.snapshot.v1";
const BOOT_TIMEOUT_MS = 900;

type Snapshot = {
  userId: string;
  email: string | null;
  emailConfirmedAt: string | null;
  displayName: string | null;
  savedAt: number;
};

type Listener = (state: AuthBootState) => void;

export type AuthBootState = {
  ready: boolean;
  session: Session | null;
  user: User | null;
  /** Last-known user from before this tab was opened. Survives reloads. */
  optimisticUser: Snapshot | null;
};

function safeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readSnapshot(): Snapshot | null {
  const s = safeStorage();
  if (!s) return null;
  try {
    const raw = s.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Snapshot;
    if (!parsed?.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSnapshot(user: User | null) {
  const s = safeStorage();
  if (!s) return;
  try {
    if (!user) {
      s.removeItem(SNAPSHOT_KEY);
      return;
    }
    const snap: Snapshot = {
      userId: user.id,
      email: user.email ?? null,
      emailConfirmedAt: user.email_confirmed_at ?? null,
      displayName:
        (user.user_metadata?.display_name as string | undefined) ?? null,
      savedAt: Date.now(),
    };
    s.setItem(SNAPSHOT_KEY, JSON.stringify(snap));
  } catch {
    /* ignore */
  }
}

const initialSnapshot = readSnapshot();

const state: AuthBootState = {
  ready: false,
  session: null,
  user: null,
  optimisticUser: initialSnapshot,
};

const listeners = new Set<Listener>();

function emit() {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch {
      /* ignore */
    }
  }
}

function setState(patch: Partial<AuthBootState>) {
  Object.assign(state, patch);
  emit();
}

let readyPromise: Promise<void> | null = null;

function startBoot(): Promise<void> {
  if (typeof window === "undefined") {
    // SSR — never block, never claim ready (the client takes over on hydrate).
    return Promise.resolve();
  }
  if (readyPromise) return readyPromise;

  readyPromise = new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (!state.ready) setState({ ready: true });
      resolve();
    };

    // Hard timeout — UI must never be blocked > BOOT_TIMEOUT_MS.
    const timer = window.setTimeout(finish, BOOT_TIMEOUT_MS);

    withTimeout(supabase.auth.getSession(), BOOT_TIMEOUT_MS, "auth boot")
      .then(({ data }) => {
        const session = data.session ?? null;
        const user = session?.user ?? null;
        setState({ session, user });
        writeSnapshot(user);
        window.clearTimeout(timer);
        finish();
      })
      .catch((err) => {
        window.clearTimeout(timer);
        setState({ session: null, user: null });
        // P0 (audit 2.1): never let an auth-boot rejection silently lock the
        // splash. Report so we get a signal, force-ready the UI, then
        // navigate to /login so the user is never stranded on the splash
        // when the initial session restore fails (offline, hung refresh,
        // localStorage parse error, etc.).
        void import("@/lib/error-reporter")
          .then(({ reportClientError }) =>
            reportClientError({
              source: "auth-boot",
              message: err instanceof Error ? err.message : String(err),
              stack: err instanceof Error ? err.stack ?? null : null,
            }),
          )
          .catch(() => {});
        finish();
        try {
          const path = window.location.pathname;
          // Don't bounce when already on a public/auth route — that would
          // cause a flicker loop. /auth/callback handles its own recovery.
          // Admin sign-in surfaces are public too — bouncing them to the
          // user-facing /login makes /admin unreachable on cold-boot when
          // Supabase getSession() times out (BUG 1 root cause).
          const isPublic =
            path === "/login" ||
            path === "/auth" ||
            path.startsWith("/auth/") ||
            path === "/reset-password" ||
            path === "/forgot-password" ||
            path === "/admin/login" ||
            path === "/admin/forgot-password" ||
            path === "/admin/reset-password" ||
            // /membership/success is the post-checkout landing from HitPay.
            // The user IS authenticated — Supabase session just hasn't
            // re-hydrated yet on the return navigation. Bouncing to /login
            // here makes a paying customer think their payment failed.
            // The success page handles its own auth-aware confirmation
            // (bounded polling on confirmMembershipCheckoutReturn).
            path === "/membership/success";
          if (!isPublic) {
            // Admin routes bounce to /admin/login (never /login) so non-staff
            // recovery flows still reach the correct sign-in surface.
            const target = path.startsWith("/admin") ? "/admin/login" : "/login";
            // Preserve the URL we're bouncing FROM so /login can send the
            // user back after sign-in — never silently to home.
            const search = window.location.search ?? "";
            const here = path + search;
            const url =
              target === "/login" && here && here !== "/"
                ? `${target}?redirect=${encodeURIComponent(here)}`
                : target;
            window.location.assign(url);
          }
        } catch {
          /* ignore */
        }
      });

    // Keep state in sync with subsequent auth changes.
    // Single source of truth for ALL auth side-effects:
    // session/user state, snapshot persistence, lapse marker, deeplink replay.
    supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user ?? null;
      setState({ session: session ?? null, user });
      writeSnapshot(user);
      navLog("auth", `event=${event}`, { hasUser: !!user });
      if (user) {
        clearAuthLapse();
        if (event === "SIGNED_IN") setTimeout(() => replayDeferredDeepLinkOnAuth(), 0);
      } else if (event === "SIGNED_OUT") {
        markAuthLapse();
      }
      // Any auth event also implies "we know the answer now".
      if (!state.ready) finish();
    });

  });

  return readyPromise;
}

// Kick off as soon as this module is imported in the browser.
if (typeof window !== "undefined") {
  void startBoot();
}

export const authBoot = {
  ready: () => startBoot(),
  getState: (): AuthBootState => state,
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** Best-effort sync read — true if a Supabase session was ever persisted. */
  hasOptimisticUser: (): boolean => !!state.optimisticUser,
};
