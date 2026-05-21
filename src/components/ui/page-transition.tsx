import type { ReactNode } from "react";

/**
 * Page transition.
 *
 * Static-premium pass: previously rendered a Framer Motion opacity fade on
 * every route change, which (a) pinned a GPU layer via `will-change: opacity`
 * for the lifetime of the route subtree and (b) added an animation frame to
 * every tab switch. The new implementation is a plain wrapper — TanStack
 * Router already renders the next route synchronously, so this is the fastest
 * possible swap. Keeps the component as an extension point in case we want a
 * very small CSS-only fade back in later.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
