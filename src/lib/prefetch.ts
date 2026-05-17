import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { getCart } from "@/lib/cart.functions";
import { supabase } from "@/integrations/supabase/client";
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
  const [ready, setReady] = useState<{ checked: boolean; signedIn: boolean }>({
    checked: false,
    signedIn: false,
  });
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setReady({ checked: true, signedIn: !!data.session });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setReady({ checked: true, signedIn: !!s });
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);
  return ready;
}

/**
 * Routes that aren't bottom tabs but are reached constantly from them.
 * Warming the chunks while the device is idle removes the "first-tap lag"
 * users feel when opening the host flow, the map, their hosting list, or
 * notifications. Safe — these are public route shells; loaders gate auth
 * themselves so prefetch never makes an authed request prematurely.
 */
const SECONDARY_PRELOAD_PATHS = [
  "/sessions/new",
  "/sessions/map",
  "/sessions/mine",
  "/notifications",
] as const;

/**
 * Background-prefetch the bottom-tab routes once the home tab is idle.
 * Preloads route components + loaders so swapping tabs feels instant.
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
        // preloadRoute pulls in the chunk + runs the loader (which warms Query cache).
        router.preloadRoute({ to: to as any }).catch(() => {});
      }
      // Warm the heaviest secondary routes too, so the first tap on the
      // host FAB / map / hosting list / bell never blocks on chunk fetch.
      for (const to of SECONDARY_PRELOAD_PATHS) {
        router.preloadRoute({ to: to as any }).catch(() => {});
      }
      // Guard: only warm the cart cache once we know the user is signed in,
      // otherwise getCart() throws 401 and pollutes the cache with errors.
      if (auth.checked && auth.signedIn) {
        qc
          .prefetchQuery({
            queryKey: ["cart"],
            queryFn: () => getCart(),
          })
          .catch((err) => logQueryError(["cart"], err, { source: "prefetch" }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [paths.join("|"), auth.checked, auth.signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
}
