// P0 (audit 9.1): arm globalThis error/unhandledrejection listeners BEFORE any
// other import so pre-React module-init throws are captured. error-capture
// installs idempotently and is safe on server + client.
import type { ErrorComponentProps } from "@tanstack/react-router";
import "./lib/error-capture";
import { QueryClient } from "@tanstack/react-query";
import { createRouter, useRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { createAppQueryClient } from "./lib/query-client";
import { registerQueryClient } from "./lib/query-client-registry";
import { reportClientError } from "./lib/error-reporter";
import { plantBackReferrer } from "./components/navigation/BackButton";

function DefaultErrorComponent({ error: rawError, reset }: ErrorComponentProps) {
  const error = rawError instanceof Error ? rawError : new Error(String(rawError));
  // Belt-and-braces: this only renders if the root errorComponent itself fails.
  // Always reports — never relies on a higher boundary catching it.
  if (typeof window !== "undefined") {
    void reportClientError({
      source: "router.defaultErrorComponent",
      message: error?.message ?? String(error),
      stack: error?.stack ?? null,
      route: window.location.pathname,
    });
  }
  // Lazily grab router so we can fully recover (re-run loaders), not just reset boundary.
  let invalidate: (() => void) | undefined;
  try {
    invalidate = useRouter().invalidate;
  } catch {
    /* outside router */
  }

  return (
    <div
      role="alert"
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
        background: "#0b0b0d",
        color: "#f5f5f7",
        textAlign: "center",
        gap: "16px",
      }}
    >
      <h1 style={{ fontSize: 22, margin: 0 }}>Something went wrong</h1>
      <p style={{ opacity: 0.75, maxWidth: 420, margin: 0 }}>
        We've logged the error and our team has been notified. You can try again or head home.
      </p>
      <div style={{ display: "flex", gap: 12 }}>
        <button
          onClick={() => {
            invalidate?.();
            reset();
          }}
          style={{
            padding: "10px 18px",
            borderRadius: 999,
            border: 0,
            background: "#f5f5f7",
            color: "#0b0b0d",
            fontWeight: 600,
          }}
        >
          Try again
        </button>
        <button
          onClick={() => {
            if (typeof window !== "undefined") window.location.href = "/";
          }}
          style={{
            padding: "10px 18px",
            borderRadius: 999,
            border: "1px solid #2a2a2e",
            background: "transparent",
            color: "#f5f5f7",
            fontWeight: 600,
          }}
        >
          Go home
        </button>
      </div>
    </div>
  );
}

export const getRouter = () => {
  const queryClient: QueryClient = createAppQueryClient();
  // 026 T046: auth-boot empties this cache on SIGNED_OUT. It cannot import
  // React Query itself, so the client is registered here.
  registerQueryClient(queryClient);

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Restore scroll keyed by full location path + search params + hash.
    // Keying by pathname + searchStr + hash ensures tab changes (?tab=fixtures vs ?tab=overview)
    // and filtered lists maintain independent scroll positions, while tapping a tab pill or returning
    // to the exact URL restores the user's scroll state.
    getScrollRestorationKey: (location) =>
      `${location.pathname}${location.searchStr || ""}${location.hash ? `#${location.hash}` : ""}`,
    // Preload route code + data on hover/touchstart for instant transitions.
    defaultPreload: "intent",
    defaultPreloadDelay: 30,
    // Let TanStack Query own data freshness.
    defaultPreloadStaleTime: 0,
    // Avoid pending flashes on near-instant transitions.
    defaultPendingMs: 200,
    defaultPendingMinMs: 150,
    // Last-resort fallback: fires when a route has no errorComponent AND the
    // root errorComponent itself throws. Always reports + offers recovery.
    defaultErrorComponent: DefaultErrorComponent,
  });

  // Router-level referrer tracking: automatically record in-app navigations
  // so BackButton can resolve genuine referrer across all pages without manual planting.
  if (typeof window !== "undefined") {
    router.subscribe("onResolved", (event) => {
      if (event.fromLocation && event.toLocation) {
        const fromPath = event.fromLocation.pathname;
        const toPath = event.toLocation.pathname;
        if (fromPath && fromPath !== toPath) {
          const fullFrom = `${fromPath}${event.fromLocation.searchStr || ""}${event.fromLocation.hash ? `#${event.fromLocation.hash}` : ""}`;
          plantBackReferrer(fullFrom);
        }
      }
    });
  }

  return router;
};
