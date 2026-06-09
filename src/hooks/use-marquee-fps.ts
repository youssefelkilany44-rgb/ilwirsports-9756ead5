import { useEffect } from "react";

/**
 * Lightweight FPS sampler for the auto-scrolling marquee.
 *
 * - No-op when SSR, when `prefers-reduced-motion: reduce` is set, or when
 *   the page is hidden (so we never measure paused animations).
 * - Samples via requestAnimationFrame for ~`durationMs`, then emits a single
 *   `performance.mark` + `performance.measure` and a `console.debug` log.
 * - Designed to be cheap: one rAF loop, no state updates, no React re-renders.
 *
 * Use to verify the marquee stays >50fps on mobile/tablet.
 */
export function useMarqueeFps(
  label: string,
  opts: { enabled?: boolean; durationMs?: number } = {},
) {
  const { enabled = true, durationMs = 4000 } = opts;

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined") return;
    if (document.visibilityState === "hidden") return;
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) return;

    let raf = 0;
    let frames = 0;
    const start = performance.now();
    const mark = `${label}:start`;
    try { performance.mark(mark); } catch { /* ignore */ }

    const tick = (now: number) => {
      frames++;
      if (now - start >= durationMs) {
        const elapsed = now - start;
        const fps = (frames / elapsed) * 1000;
        try {
          performance.measure(label, { start, duration: elapsed, detail: { fps } });
        } catch { /* ignore */ }
        // eslint-disable-next-line no-console
        console.debug(`[marquee-fps] ${label}: ${fps.toFixed(1)} fps over ${elapsed.toFixed(0)}ms`);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [label, enabled, durationMs]);
}
