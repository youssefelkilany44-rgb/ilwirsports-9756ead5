/**
 * useAskPillAboveFab — shared floating-action layout policy (Anti-Gravity DEF-02).
 *
 * The global Ask ILWIR pill reads `--floating-safe-bottom`; the shared
 * FloatingActionButton occupies `--fab-offset .. --fab-offset + 3.5rem`.
 * Any route that mounts a FAB must lift the pill above the FAB zone while
 * mounted, or the two collide at 320–430px widths.
 *
 * Previously each route hand-rolled its own override (sessions did, clubs
 * did not — hence the collision). Call this hook from any route that
 * renders a FloatingActionButton instead of copying the magic values.
 */
import { useEffect } from "react";

export function useAskPillAboveFab() {
  useEffect(() => {
    if (typeof document === "undefined") return;
    const rootStyle = document.documentElement.style;
    const previous = rootStyle.getPropertyValue("--floating-safe-bottom");
    rootStyle.setProperty(
      "--floating-safe-bottom",
      "calc(var(--fab-offset) + 3.5rem + 0.75rem)",
    );
    return () => {
      if (previous) rootStyle.setProperty("--floating-safe-bottom", previous);
      else rootStyle.removeProperty("--floating-safe-bottom");
    };
  }, []);
}
