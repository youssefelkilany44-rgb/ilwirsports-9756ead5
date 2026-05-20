import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse, markAuthLapse } from "@/lib/auth-lapse";
import { consumeDeepLink } from "@/lib/deferred-deeplink";
import { authBoot, type AuthBootState } from "@/lib/auth-boot";

/**
 * On a successful sign-in, replay any stashed premium deep link (e.g.
 * /invite/<TOKEN>) so the user lands on the cinematic flow they
 * originally tapped — not a generic dashboard. Best-effort, fail-quiet.
 */
function replayDeferredDeepLink() {
  if (typeof window === "undefined") return;
  const intent = consumeDeepLink();
  if (!intent?.href) return;
  if (window.location.pathname + window.location.search === intent.href) return;
  window.location.assign(intent.href);
}

export function useAuth() {
  const initial = authBoot.getState();
  const [snapshot, setSnapshot] = useState<AuthBootState>(initial);
  // Belt-and-suspenders: if `authBoot` itself somehow stalls (e.g. the
  // module hot-reloaded mid-boot or `getSession` never resolves AND the
  // internal timer was descheduled by a backgrounded tab), force a "ready"
  // snapshot after 3s so no skeleton can ever lock the UI.
  const [watchdogReady, setWatchdogReady] = useState(false);

  useEffect(() => {
    const unsub = authBoot.subscribe(setSnapshot);
    void authBoot.ready();
    const t = window.setTimeout(() => setWatchdogReady(true), 3000);
    return () => {
      unsub();
      window.clearTimeout(t);
    };
  }, []);

  // Side effects tied to real auth events (sign-in/out). The boot module
  // already updates session/user; we just layer lapse + deeplink replay.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      if (s?.user) {
        clearAuthLapse();
        if (event === "SIGNED_IN") setTimeout(replayDeferredDeepLink, 0);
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
