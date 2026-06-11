import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { getCart } from "@/lib/cart.functions";
import { getIdentity } from "@/lib/profile.functions";
import { listMySessionsGrouped } from "@/lib/sessions-mine.functions";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { logQueryError } from "@/lib/query-logger";

type IdleCb = (cb: () => void) => number;
const ric: IdleCb =
  typeof window !== "undefined" && "requestIdleCallback" in window
    ? (window as any).requestIdleCallback.bind(window)
    : (cb: () => void) => window.setTimeout(cb, 250) as unknown as number;

/**
 * Tracks the auth session state so prefetches can be guarded — we never
 * prefetch authed queries (like ["cart"]) until we know the user is signed in.
 */
function useAuthReady() {
  const [ready, setReady] = useState<{
    checked: boolean;
    signedIn: boolean;
    userId: string | null;
  }>({ checked: false, signedIn: false, userId: null });
  useEffect(() => {
    let cancelled = false;
    currentSession().then((session) => {
      if (cancelled) return;
      setReady({
        checked: true,
        signedIn: !!session,
        userId: session?.user?.id ?? null,
      });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setReady({ checked: true, signedIn: !!s, userId: s?.user?.id ?? null });
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);
  return ready;
}

/**
 * Routes reached constantly from bottom tabs. Warming the chunks while the
 * device is idle removes the "first-tap lag" users feel when opening the
 * host flow, the map, hosting list, notifications, or the settings shell.
 */
const SECONDARY_PRELOAD_PATHS = [
  "/sessions/new",
  "/sessions/map",
  "/sessions/mine",
  "/notifications",
  "/settings",
  "/settings/account",
  "/settings/notifications",
  "/settings/privacy",
] as const;

/**
 * Background-prefetch the bottom-tab routes + warm the heaviest authed
 * queries (cart, identity, my-sessions) once the home tab is idle, so
 * swapping tabs feels instant on first view.
 */
export function usePrefetchTabs(paths: string[]) {
  const router = useRouter();
  const qc = useQueryClient();
  const auth = useAuthReady();
  useEffect(() => {
    let cancelled = false;
    ric(() => {
      if (cancelled) return;
      for (const to of paths) {
        router.preloadRoute({ to: to as any }).catch(() => {});
      }
      for (const to of SECONDARY_PRELOAD_PATHS) {
        router.preloadRoute({ to: to as any }).catch(() => {});
      }
      if (auth.checked && auth.signedIn) {
        qc
          .prefetchQuery({ queryKey: ["cart"], queryFn: () => getCart() })
          .catch((err) => logQueryError(["cart"], err, { source: "prefetch" }));
        qc
          .prefetchQuery({
            queryKey: ["identity", auth.userId],
            queryFn: () => getIdentity(),
          })
          .catch((err) => logQueryError(["identity"], err, { source: "prefetch" }));
        qc
          .prefetchQuery({
            queryKey: ["my-sessions-grouped"],
            queryFn: () => listMySessionsGrouped({ data: {} }),
          })
          .catch((err) =>
            logQueryError(["my-sessions-grouped"], err, { source: "prefetch" }),
          );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [paths.join("|"), auth.checked, auth.signedIn, auth.userId]); // eslint-disable-line react-hooks/exhaustive-deps
}
