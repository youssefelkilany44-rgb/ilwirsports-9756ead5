/**
 * useFpsThrottle — lightweight rAF-based FPS sampler that returns a
 * throttle factor in [0, 1]. 1.0 = full effects, lower values = scaled
 * down for low-end devices or sustained jank.
 *
 * Strategy:
 *  - Sample fps in 1s windows via requestAnimationFrame.
 *  - If avg fps over the last ~3s drops below thresholds, step the
 *    factor down. Recover slowly once fps stabilizes above the high
 *    watermark to avoid oscillation.
 *  - Skip entirely when prefers-reduced-motion is set (factor = 0).
 */
import { useEffect, useRef, useState } from "react";

const LOW = 45;   // step down below this
const MID = 50;   // hold
const HIGH = 56;  // recover above this
const STEPS = [1, 0.66, 0.4, 0.2, 0]; // factor ladder

export function useFpsThrottle(enabled: boolean = true) {
  const [factor, setFactor] = useState(1);
  const stepRef = useRef(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setFactor(0);
      return;
    }

    let raf = 0;
    let frames = 0;
    let windowStart = performance.now();
    let recentFps: number[] = [];
    let cancelled = false;

    const tick = (t: number) => {
      frames++;
      const elapsed = t - windowStart;
      if (elapsed >= 1000) {
        const fps = (frames * 1000) / elapsed;
        recentFps.push(fps);
        if (recentFps.length > 3) recentFps.shift();
        const avg = recentFps.reduce((s, v) => s + v, 0) / recentFps.length;

        let next = stepRef.current;
        if (avg < LOW && next < STEPS.length - 1) next++;
        else if (avg > HIGH && next > 0) next--;
        else if (avg < MID) {
          /* hold */
        }

        if (next !== stepRef.current) {
          stepRef.current = next;
          setFactor(STEPS[next]);
        }
        frames = 0;
        windowStart = t;
      }
      if (!cancelled) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // Pause sampling when tab is hidden so we don't down-throttle from
    // the browser pausing rAF.
    const onVis = () => {
      recentFps = [];
      windowStart = performance.now();
      frames = 0;
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [enabled]);

  return factor;
}
