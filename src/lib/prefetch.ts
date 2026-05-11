import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { getCart } from "@/lib/cart.functions";

type IdleCb = (cb: () => void) => number;
const ric: IdleCb =
  typeof window !== "undefined" && "requestIdleCallback" in window
    ? (window as any).requestIdleCallback.bind(window)
    : (cb: () => void) => window.setTimeout(cb, 250) as unknown as number;

/**
 * Background-prefetch the bottom-tab routes once the home tab is idle.
 * Preloads route components + loaders so swapping tabs feels instant.
 */
export function usePrefetchTabs(paths: string[]) {
  const router = useRouter();
  const qc = useQueryClient();
  useEffect(() => {
    let cancelled = false;
    ric(() => {
      if (cancelled) return;
      for (const to of paths) {
        // preloadRoute pulls in the chunk + runs the loader (which warms Query cache).
        router.preloadRoute({ to: to as any }).catch(() => {});
      }
      // Also keep cart hot for quick add-to-cart UX.
      qc.prefetchQuery({ queryKey: ["cart"], queryFn: () => getCart() }).catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [paths.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
}
