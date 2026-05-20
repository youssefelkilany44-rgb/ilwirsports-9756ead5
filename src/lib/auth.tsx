import { useEffect, useRef, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse, markAuthLapse } from "@/lib/auth-lapse";
import { consumeDeepLink, peekDeepLink } from "@/lib/deferred-deeplink";
import { authBoot, type AuthBootState } from "@/lib/auth-boot";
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
export function replayDeferredDeepLink(): "skipped-ssr" | "skipped-non-auth-page" | "skipped-no-intent" | "skipped-same-href" | "replayed" {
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
  const initial = authBoot.getState();
  const [snapshot, setSnapshot] = useState<AuthBootState>(initial);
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
      setSnapshot(s);
    });
    void authBoot.ready();
    const t = window.setTimeout(() => {
      navLog("auth", "watchdog forcing ready after 1200ms");
      setWatchdogReady(true);
    }, 1200);
    return () => {
      unsub();
      window.clearTimeout(t);
    };
  }, []);

  // Side effects tied to real auth events (sign-in/out). The boot module
  // already updates session/user; we just layer lapse + deeplink replay.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      navLog("auth", `event=${event}`, { hasUser: !!s?.user });
      if (s?.user) {
        clearAuthLapse();
        if (event === "SIGNED_IN") setTimeout(() => {
          const result = replayDeferredDeepLink();
          navLog("auth", "post-SIGNED_IN deeplink replay", { result });
        }, 0);
      } else if (event === "SIGNED_OUT") {
        markAuthLapse();
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  const user: User | null = snapshot.user;
  const session: Session | null = snapshot.session;
  // While the real session is still hydrating, treat the optimistic snapshot
  // as "probably signed in" so protected UI doesn't flash a skeleton/login.
  const optimisticAuthenticated = !!snapshot.optimisticUser && !snapshot.ready;

  return {
    session,
    user,
    loading: !snapshot.ready && !watchdogReady,
    isAuthenticated: !!user || optimisticAuthenticated,
    isConfirmedAuthenticated: !!user,
    signOut: () => supabase.auth.signOut(),
  };
}

