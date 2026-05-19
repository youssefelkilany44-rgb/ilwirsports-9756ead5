import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearAuthLapse, markAuthLapse } from "@/lib/auth-lapse";
import { consumeDeepLink } from "@/lib/deferred-deeplink";

/**
 * On a successful sign-in, replay any stashed premium deep link (e.g.
 * /invite/<TOKEN>) so the user lands on the cinematic flow they
 * originally tapped — not a generic dashboard. Best-effort, fail-quiet.
 */
function replayDeferredDeepLink() {
  if (typeof window === "undefined") return;
  const intent = consumeDeepLink();
  if (!intent?.href) return;
  // Avoid loops: if we're already on the same path, do nothing.
  if (window.location.pathname + window.location.search === intent.href) return;
  // Use a hard navigation so route loaders + head() re-evaluate cleanly.
  window.location.assign(intent.href);
}

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setUser(s?.user ?? null);
      if (s?.user) {
        clearAuthLapse();
        if (_event === "SIGNED_IN") {
          // Defer to next tick so React state settles before navigation.
          setTimeout(replayDeferredDeepLink, 0);
        }
      } else if (_event === "SIGNED_OUT") {
        markAuthLapse();
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) clearAuthLapse();
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  return {
    session,
    user,
    loading,
    isAuthenticated: !!user,
    signOut: () => supabase.auth.signOut(),
  };
}

