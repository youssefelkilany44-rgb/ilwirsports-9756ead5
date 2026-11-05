import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * 030 T050 — mount the Leaflet map only when it is about to be visible.
 *
 * The session-detail route mounts a ~1 850-line map component with a dynamic
 * Leaflet import, tile layer, weather and mosque fetches. Rendering it during
 * the first paint is the main reason the page feels slow on a mid-range phone.
 * This wrapper keeps the placeholder's exact height (so there is no layout
 * shift) and mounts the real children on the first intersection.
 *
 * It is deliberately dependency-free and SSR-safe: without
 * `IntersectionObserver` (or during SSR) it mounts immediately, so the map is
 * never permanently hidden.
 */
export function DeferredMapMount({
  children,
  placeholder,
  rootMargin = "200px",
  testId = "deferred-map",
}: {
  children: ReactNode;
  placeholder: ReactNode;
  rootMargin?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [mounted, rootMargin]);

  return (
    <div ref={ref} data-testid={testId} data-deferred-map={mounted ? "mounted" : "pending"}>
      {mounted ? children : placeholder}
    </div>
  );
}
