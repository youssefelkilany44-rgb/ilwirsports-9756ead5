import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { createAppQueryClient } from "./lib/query-client";

export const getRouter = () => {
  const queryClient: QueryClient = createAppQueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Restore scroll keyed by pathname instead of history entry — so tapping
    // a bottom-tab pill returns you to the exact scroll position you left,
    // even though it creates a fresh history entry. Combined with the warm
    // query cache (2-min stale / 30-min gc, no refetch-on-mount) this gives
    // the felt experience of true tab keep-alive: instant content + your
    // place restored, without the risk of bypassing route-tied hooks like
    // Route.useSearch().
    getScrollRestorationKey: (location) => location.pathname,
    // Preload route code + data on hover/touchstart for instant transitions.
    defaultPreload: "intent",
    defaultPreloadDelay: 30,
    // Let TanStack Query own data freshness.
    defaultPreloadStaleTime: 0,
    // Avoid pending flashes on near-instant transitions.
    defaultPendingMs: 200,
    defaultPendingMinMs: 150,
  });

  return router;
};
