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
