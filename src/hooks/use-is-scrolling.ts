import { useEffect, useState } from "react";

/**
 * Returns `true` while the window is actively scrolling. Debounced — flips
 * back to `false` `idleMs` after the last scroll event.
 *
 * Used by ambient/decorative animation layers (atmosphere halos, pillar
 * particles) so they can freeze during scroll, eliminating compositor
 * contention with the scrolling content. Re-renders only on transitions,
 * not per scroll event.
 */
export function useIsScrolling(idleMs = 160): boolean {
  const [scrolling, setScrolling] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer = 0 as unknown as number;
    let active = false;

    const onScroll = () => {
      if (!active) {
        active = true;
        setScrolling(true);
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        active = false;
        setScrolling(false);
      }, idleMs) as unknown as number;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
    };
  }, [idleMs]);

  return scrolling;
}
