// 022 UX test support — renders a subtree inside a real (memory) router so
// `<Link>` and other router hooks resolve, then hands it to axe-core.
//
// Why this exists: axe-core is the engine under the already-declared
// `@axe-core/playwright` devDependency, so it is resolvable in node_modules
// without adding anything to package.json. `vitest-axe` is absent, so we call
// `axe.run` directly and assert on the violation list.
//
// `color-contrast` cannot be evaluated without layout, so happy-dom reports it
// as `incomplete` rather than pass or fail. Callers must not assert on it.
// `label-content-name-mismatch` is worse than incomplete under happy-dom: axe's
// on-screen visibility gate (`_isVisibleOnScreen`) needs a real layout, and
// happy-dom gives every element a 0×0 rect, so the rule comes back
// `inapplicable` — it never matches a single node. 022-ux-a11y.test.tsx
// therefore implements that rule's comparison directly instead of asking axe.
import * as React from "react";
import { render, cleanup, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  Outlet,
} from "@tanstack/react-router";
import { LocaleStoreProvider, type Locale } from "@/lib/i18n";
// `ReturnType<typeof axe.run>` resolves to the LAST overload, which is the
// callback form and returns void — so name the result type directly.
import axe, { type AxeResults } from "axe-core";

const ProbeCtx = React.createContext<React.ReactNode>(null);

/**
 * Link targets the probed components use.
 *
 * TanStack's `<Link>` throws "Element type is invalid ... got: undefined" when
 * `to` names a route the router cannot resolve — and the failure surfaces in
 * whichever component holds the link, not at the link. The probe router
 * therefore registers every path a probed component links to as a dummy route.
 * None of them render: only the subtree handed to `renderInProbe` does, so
 * adding a path cannot change a scan.
 */
const PROBE_LINK_TARGETS = [
  "/admin/login",
  "/become-organizer",
  "/compete",
  "/discover",
  "/leagues",
  "/leagues/$leagueId",
  "/leagues/new",
  "/sessions",
  "/sessions/$sessionId",
  "/store",
];

const rootRoute = createRootRoute({
  component: () => (
    <>
      <ProbeCtx.Consumer>{(c) => c}</ProbeCtx.Consumer>
      <Outlet />
    </>
  ),
});
const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "$" }),
  ...PROBE_LINK_TARGETS.map((path) => createRoute({ getParentRoute: () => rootRoute, path })),
]);

export const AXE_TAGS = ["wcag2a", "wcag21a", "wcag2aa", "wcag21aa", "best-practice"] as const;

export type AxeScan = AxeResults;

/**
 * Render `ui` inside router + locale + a query client WITHOUT running axe and
 * WITHOUT cleaning up. Needed when the test must interact with the tree first
 * (typing into a search box, waiting for a debounced fetch) before scanning it.
 *
 * `RouterProvider` mounts its route tree asynchronously, so this is async: it
 * resolves once the probe subtree is actually in the document.
 */
export async function renderInProbe(ui: React.ReactElement, locale: Locale = "en") {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/__axe_probe__"] }),
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <LocaleStoreProvider initial={locale}>
        <ProbeCtx.Provider value={ui}>
          <RouterProvider router={router} />
        </ProbeCtx.Provider>
      </LocaleStoreProvider>
    </QueryClientProvider>,
  );
  // Flush the router's mount (and any microtask it queued) before returning.
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  return { rendered, router };
}

/** Render `ui` inside router + locale and run axe over the rendered DOM. */
export async function scanWithAxe(
  ui: React.ReactElement,
  locale: Locale = "en",
): Promise<{ result: AxeScan }> {
  const { rendered } = await renderInProbe(ui, locale);
  const result = await axe.run(rendered.container, {
    runOnly: { type: "tag", values: [...AXE_TAGS] },
  });
  cleanup();
  return { result };
}

export function violationIds(scan: AxeScan): string[] {
  return scan.violations.map((v) => v.id).sort();
}
