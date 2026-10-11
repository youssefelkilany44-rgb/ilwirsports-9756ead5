import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
// auth-lapse side-effects now live in auth-boot.ts
import { consumeDeepLink, peekDeepLink } from "@/lib/deferred-deeplink";
import { authBoot, AUTH_BOOT_SERVER_STATE } from "@/lib/auth-boot";
import { navLog } from "@/lib/nav-log";

/**
 * On a successful sign-in, replay any stashed premium deep link (e.g.
 * /invite/<TOKEN>) so the user lands on the cinematic flow they
 * originally tapped — not a generic dashboard. Best-effort, fail-quiet.
 *
 * IMPORTANT: only fire on `/auth/*` callback pages. `/login` and the
 * password pages already navigate via their own `?redirect=` handling —
 * a hard `window.location.assign` here would race that soft nav and
 * leave the app in a half-rendered, frozen state (tabs unclickable,
 * overlays stuck). On `/auth/*` there is no in-flight app state to
 * preserve, so a hard nav to the deep link is safe and desirable.
 */
export function replayDeferredDeepLink():
  | "skipped-ssr"
  | "skipped-non-auth-page"
  | "skipped-no-intent"
  | "skipped-same-href"
  | "replayed" {
  if (typeof window === "undefined") return "skipped-ssr";
  const path = window.location.pathname;
  if (!path.startsWith("/auth")) {
    navLog("deeplink", "replay skipped (not /auth/*)", { path, peek: peekDeepLink() });
    return "skipped-non-auth-page";
  }
  const intent = consumeDeepLink();
  if (!intent?.href) {
    navLog("deeplink", "replay skipped (no intent)");
    return "skipped-no-intent";
  }
  if (path + window.location.search === intent.href) {
    navLog("deeplink", "replay skipped (already at href)", { href: intent.href });
    return "skipped-same-href";
  }
  navLog("deeplink", "replaying", intent);
  window.location.assign(intent.href);
  return "replayed";
}

export function useAuth() {
  // Hydration-stable read (React #418, 2026-10-12): while hydrating, React
  // renders with the SERVER snapshot (auth not ready, nobody signed in), which
  // is exactly what SSR produced; the live client state is applied right after.
  // Seeding from authBoot.getState() made the first client render disagree with
  // the server HTML on every auth-dependent surface.
  const snapshot = useSyncExternalStore(
    authBoot.subscribe,
    authBoot.getState,
    () => AUTH_BOOT_SERVER_STATE,
  );
  const initial = snapshot;
  // Belt-and-suspenders: if `authBoot` itself somehow stalls, force a ready
  // snapshot quickly so no skeleton can ever lock the UI.
  const [watchdogReady, setWatchdogReady] = useState(false);
  const lastReadyRef = useRef<boolean>(initial.ready);

  useEffect(() => {
    const unsub = authBoot.subscribe((s) => {
      if (s.ready && !lastReadyRef.current) {
        navLog("auth", "authReady=true", { hasUser: !!s.user, hasSession: !!s.session });
        lastReadyRef.current = true;
      }
    });
    void authBoot.ready();
    const t = window.setTimeout(() => {
      // DEF-04: a resolved auth must never pay the watchdog tax. Without this
      // guard every useAuth mount — however fast auth answered — logged a
      // "forcing ready" line at 1200ms, burying real hang signals in noise.
      // The hang-recovery path (setWatchdogReady) is preserved verbatim.
      if (lastReadyRef.current || authBoot.getState().ready) return;
      navLog("auth", "watchdog forcing ready after 1200ms");
      setWatchdogReady(true);
    }, 1200);
    return () => {
      unsub();
      window.clearTimeout(t);
    };
  }, []);

  // NOTE: auth side-effects (lapse marker, deep-link replay) live in the
  // single subscriber inside `auth-boot.ts`. Do NOT add a second
  // `supabase.auth.onAuthStateChange` listener here — the regression test
  // `src/test/auth-listener-count.test.ts` enforces exactly one subscriber.

  const user: User | null = snapshot.user;
  const session: Session | null = snapshot.session;
  // While the real session is still hydrating, treat the optimistic snapshot
  // as "probably signed in" so protected UI doesn't flash a skeleton/login.
  const optimisticAuthenticated = !!snapshot.optimisticUser && !snapshot.ready;

  return {
    session,
    user,
    loading: !snapshot.ready && !watchdogReady,
    /**
     * True only when the auth client actually answered. Gate sign-in WALLS
     * on this, never on `loading`: the 1200ms watchdog (and the 900ms boot
     * timeout) manufacture "not loading" out of "still unknown", and a wall
     * rendered from unknown is the signed-in-player flash. See
     * shouldShowAuthWall in session-detail-state.ts.
     */
    authConfirmed: !!snapshot.authConfirmed,
    actorRevision: snapshot.actorRevision,
    isAuthenticated: !!user || optimisticAuthenticated,
    isConfirmedAuthenticated: !!user,
    signOut: () => supabase.auth.signOut(),
  };
}
