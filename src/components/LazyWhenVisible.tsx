import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Defers rendering its children until the browser is idle and the wrapper is
 * near the viewport. Used on the store for below-the-fold widgets whose JS and
 * data are not needed for the first paint (issue #644). Server render and the
 * first client render both output the empty wrapper, so hydration matches.
 */
export function LazyWhenVisible({
  children,
  minHeight = 0,
  rootMargin = "320px 0px",
  className,
}: {
  children: ReactNode;
  minHeight?: number;
  rootMargin?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    // Already near the viewport on mount -> reveal after first paint.
    const top = el.getBoundingClientRect().top;
    if (top < window.innerHeight + 320) {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);

  useEffect(() => {
    if (!inView || show) return;
    const idle = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    if (typeof idle === "function") {
      const id = idle(() => setShow(true), { timeout: 1200 });
      return () => {
        const cancel = (
          window as unknown as { cancelIdleCallback?: (handle: number) => void }
        ).cancelIdleCallback;
        if (typeof cancel === "function") cancel(id);
      };
    }
    const timer = window.setTimeout(() => setShow(true), 120);
    return () => window.clearTimeout(timer);
  }, [inView, show]);

  return (
    <div ref={ref} className={className} style={minHeight ? { minHeight } : undefined}>
      {show ? children : null}
    </div>
  );
}
