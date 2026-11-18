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
import { reconcilePersonalizationActor } from "@/lib/personalization-draft-session";
import { resetQueryCacheForSignOut } from "@/lib/query-client-registry";

/**
 * Replay any stashed premium deep link after a successful sign-in.
 * Only fires on /auth/* callback pages — /login owns its own ?redirect= flow.
 */
function replayDeferredDeepLinkOnAuth(): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;
  // R202: the callback now owns its awaited exchange and destination. An
  // eager SIGNED_IN hard navigation here races that exchange on mobile and
  // can tear down the callback before profile/next resolution has settled.
  if (path === "/auth/callback") return;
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
  /**
   * True only when the auth client actually answered (getSession resolved)
   * or an auth event arrived. The BOOT_TIMEOUT_MS fallback sets `ready`
   * WITHOUT this flag: a timeout means "we gave up waiting", never
   * "the visitor is anonymous". Consumers that wall on anonymity must gate
   * on this flag, not on `ready` — otherwise a signed-in player on slow
   * auth sees a sign-in wall for a session that was still resolving.
   * AUTH_LOADING != ANONYMOUS.
   */
  authConfirmed: boolean;
  /** Changes on actor boundaries, including transitions batched into one React render. */
  actorRevision: number;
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
    if (raw) {
      const parsed = JSON.parse(raw) as Snapshot;
      if (parsed?.userId) return parsed;
    }
    // Also inspect Supabase auth token keys in localStorage
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) {
        const item = s.getItem(k);
        if (item) {
          const parsed = JSON.parse(item);
          const u = parsed?.user ?? parsed?.currentSession?.user;
          if (u?.id) {
            return {
              userId: u.id,
              email: u.email ?? null,
              emailConfirmedAt: u.email_confirmed_at ?? null,
              displayName: (u.user_metadata?.display_name as string | undefined) ?? null,
              savedAt: Date.now(),
            };
          }
        }
      }
    }
    return null;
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
      displayName: (user.user_metadata?.display_name as string | undefined) ?? null,
      savedAt: Date.now(),
    };
    s.setItem(SNAPSHOT_KEY, JSON.stringify(snap));
  } catch {
    /* ignore */
  }
}

const initialSnapshot = readSnapshot();

/**
 * What the SERVER renders with: auth never resolves during SSR. React must
 * hydrate with this exact snapshot (useSyncExternalStore getServerSnapshot),
 * or every auth-dependent surface throws React #418 (2026-10-12).
 */
export const AUTH_BOOT_SERVER_STATE: AuthBootState = Object.freeze({
  ready: false,
  session: null,
  user: null,
  optimisticUser: null,
  authConfirmed: false,
  actorRevision: 0,
});

let state: AuthBootState = {
  ready: false,
  session: null,
  user: null,
  optimisticUser: initialSnapshot,
  authConfirmed: false,
  actorRevision: 0,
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
  state = { ...state, ...patch };
  emit();
}

function acceptSession(session: Session | null, signedOut = false) {
  const user = session?.user ?? null;
  reconcilePersonalizationActor(user?.id ?? null,
    state.authConfirmed ? state.user?.id ?? null : undefined, signedOut);
  const changed = signedOut || (state.authConfirmed && state.user?.id !== user?.id);
  setState({ session, user, authConfirmed: true, actorRevision: state.actorRevision + (changed ? 1 : 0) });
  writeSnapshot(user);
}

let readyPromise: Promise<void> | null = null;

function getInitialSession() {
  try {
    if (typeof supabase.auth?.getSession !== "function") {
      return Promise.reject(new Error("AUTH_CLIENT_UNAVAILABLE:getSession"));
    }
    return supabase.auth.getSession();
  } catch (error) {
    return Promise.reject(error);
  }
}

function startBoot(): Promise<void> {
  if (typeof window === "undefined") {
    // SSR — never block, never claim ready (the client takes over on hydrate).
    return Promise.resolve();
  }
  if (readyPromise) return readyPromise;

  readyPromise = new Promise<void>((resolve) => {
    let settled = false;
    let authEventRevision = 0;
    const startedAt = Date.now();
    const finish = () => {
      if (settled) return;
      settled = true;
      if (!state.ready) setState({ ready: true });
      // R202: privacy-minimal proof that the actual client auth guard
      // answered, or that it only fell back after the 900ms watchdog.
      // Import lazily to avoid a circular authBoot -> analytics -> user chain.
      const outcome = state.authConfirmed ? "confirmed" : "unconfirmed";
      const duration_ms = Math.min(30_000, Math.max(0, Date.now() - startedAt));
      void import("@/lib/analytics")
        .then(({ track }) => track("auth.gate.result", { outcome, duration_ms }))
        .catch(() => {});
      resolve();
    };

    // Hard timeout — UI must never be blocked > BOOT_TIMEOUT_MS.
    const timer = window.setTimeout(finish, BOOT_TIMEOUT_MS);

    withTimeout(getInitialSession(), BOOT_TIMEOUT_MS, "auth boot")
      .then(({ data, error }) => {
        if (authEventRevision !== 0) return;
        if (error) throw error;
        const session = data.session ?? null;
        acceptSession(session);
        window.clearTimeout(timer);
        finish();
      })
      .catch((err) => {
        if (authEventRevision !== 0) return;
        window.clearTimeout(timer);
        // Only clear session if no optimistic user exists
        if (!state.optimisticUser) {
          setState({ session: null, user: null });
        }
        // Report client error to monitoring without interrupting user routing
        void import("@/lib/error-reporter")
          .then(({ reportClientError }) =>
            reportClientError({
              source: "auth-boot",
              message: err instanceof Error ? err.message : String(err),
              stack: err instanceof Error ? (err.stack ?? null) : null,
            }),
          )
          .catch(() => {});
        finish();
      });

    // Keep state in sync with subsequent auth changes.
    // Single source of truth for ALL auth side-effects:
    // session/user state, snapshot persistence, lapse marker, deeplink replay.
    if (typeof supabase.auth?.onAuthStateChange === "function") {
      supabase.auth.onAuthStateChange((event, session) => {
        authEventRevision += 1;
        const user = session?.user ?? null;
        acceptSession(session ?? null, event === "SIGNED_OUT");
        navLog("auth", `event=${event}`, { hasUser: !!user });
        if (user) {
          clearAuthLapse();
          if (event === "SIGNED_IN") setTimeout(() => replayDeferredDeepLinkOnAuth(), 0);
        } else if (event === "SIGNED_OUT") {
          markAuthLapse();
          // 026 T046: every cached query belongs to the account that just
          // left. Emptying the cache here is what stops a second account in
          // the same tab from being painted with the first one's data.
          resetQueryCacheForSignOut();
        }
        // Any auth event also implies "we know the answer now".
        if (!state.ready) finish();
      });
    }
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
