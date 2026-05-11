/**
 * Lightweight performance logging.
 *
 * Goals:
 *  - Validate the recent perf work in production with real-user metrics.
 *  - Cheap: no extra deps, no per-frame allocations, sampled by default.
 *  - Routes to existing analytics pipeline (`track` -> analytics_events).
 *
 * Three signals exposed:
 *  1. `logImageLoad`     — time-to-decode for a single <img> (via SmartImage).
 *  2. `useScrollFps`     — rolling FPS + virtualization effectiveness while a
 *                          virtualized list is mounted.
 *  3. `useTabSwitchTti`  — wall time between bottom-tab clicks and the next
 *                          paint where the destination route is rendered.
 */
import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { track } from "@/lib/analytics";

// Sample 1-in-N events to keep ingest cost bounded.
const SAMPLE = {
  imageLoad: 0.1, // 10% of image loads
  scrollFps: 1, // every mount, but only the summary
  tabSwitch: 1, // every navigation between known tabs
};

function sampled(rate: number) {
  return Math.random() < rate;
}

// ---------- 1. Image load timing -------------------------------------------

export function logImageLoad(args: {
  url: string;
  bytes?: number;
  ms: number;
  width?: number;
  cached?: boolean;
}) {
  if (!sampled(SAMPLE.imageLoad)) return;
  track("perf.image_load", {
    // Truncate URL to keep payload bounded; full URL not needed for stats.
    url: args.url.slice(0, 240),
    ms: Math.round(args.ms),
    width: args.width,
    bytes: args.bytes,
    cached: args.cached ?? false,
  });
}

// ---------- 2. Scroll FPS + virtualization ---------------------------------

/**
 * Tracks rolling FPS during scroll. Reports a single summary on unmount with
 * min/avg fps, total frames, and (optional) virtualization stats.
 *
 * Pass `getVirtualStats` to attach how many rows were rendered vs. total.
 */
export function useScrollFps(
  surface: string,
  getVirtualStats?: () => { rendered: number; total: number },
) {
  const stateRef = useRef({
    frames: 0,
    minFps: Infinity,
    sumFps: 0,
    samples: 0,
    lastTs: 0,
    rafId: 0,
    scrolling: false,
    scrollStop: 0,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const st = stateRef.current;

    const tick = (ts: number) => {
      st.frames += 1;
      if (st.lastTs) {
        const dt = ts - st.lastTs;
        if (dt > 0) {
          const fps = 1000 / dt;
          st.sumFps += fps;
          st.samples += 1;
          if (fps < st.minFps) st.minFps = fps;
        }
      }
      st.lastTs = ts;
      if (st.scrolling) st.rafId = requestAnimationFrame(tick);
    };

    const onScroll = () => {
      if (!st.scrolling) {
        st.scrolling = true;
        st.lastTs = 0;
        st.rafId = requestAnimationFrame(tick);
      }
      window.clearTimeout(st.scrollStop);
      st.scrollStop = window.setTimeout(() => {
        st.scrolling = false;
        cancelAnimationFrame(st.rafId);
      }, 200) as unknown as number;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(st.rafId);
      window.clearTimeout(st.scrollStop);
      if (st.samples > 0 && sampled(SAMPLE.scrollFps)) {
        const v = getVirtualStats?.();
        track("perf.scroll_fps", {
          surface,
          avg_fps: Math.round(st.sumFps / st.samples),
          min_fps: Math.round(st.minFps),
          frames: st.frames,
          virt_rendered: v?.rendered,
          virt_total: v?.total,
          virt_ratio:
            v && v.total > 0 ? Number((v.rendered / v.total).toFixed(3)) : undefined,
        });
      }
    };
  }, [surface]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- 3. Tab-switch TTI ----------------------------------------------

const TAB_PATHS = new Set(["/", "/sessions", "/clubs", "/deen", "/store", "/profile"]);
let pendingTab: { from: string; to: string; t0: number } | null = null;

/** Call from a tab Link's onClick to mark t0 for the next navigation. */
export function markTabSwitchStart(to: string) {
  if (typeof performance === "undefined") return;
  pendingTab = { from: location.pathname, to, t0: performance.now() };
}

/**
 * Mount once near the router root. Whenever the resolved pathname matches a
 * pending tab nav, emit `perf.tab_switch_tti` with the wall-clock duration.
 */
export function useTabSwitchTti() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    if (!pendingTab) return;
    if (!TAB_PATHS.has(path)) return;
    if (path !== pendingTab.to) return;
    const ms = performance.now() - pendingTab.t0;
    const sample = pendingTab;
    pendingTab = null;
    // Wait one frame so we measure actual paint, not just route resolution.
    requestAnimationFrame(() => {
      if (!sampled(SAMPLE.tabSwitch)) return;
      track("perf.tab_switch_tti", {
        from: sample.from,
        to: sample.to,
        ms: Math.round(ms),
      });
    });
  }, [path]);
}
