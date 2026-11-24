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
 *  3. `useTabSwitchTti`  - click to the next frame after route commit.
 *                          A route-to-frame proxy, not paint or Web Vitals.
 */
import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import { track } from "@/lib/analytics";

// Sample 1-in-N events to keep ingest cost bounded.
const SAMPLE = {
  imageLoad: 0.1, // default rate; per-surface override below
  scrollFps: 1, // every mount, but only the summary
  tabSwitch: 1, // every navigation between known tabs
};

// Per-surface image-load sampling. High-volume grids sample less so a single
// scroll doesn't flood ingest; rare hero images sample 1:1.
const IMAGE_SURFACE_SAMPLE: Record<string, number> = {
  "store-hero": 1,
  "home-hero": 1,
  "gallery-cover": 0.5,
  "store-grid": 0.05,
  "gallery-grid": 0.05,
  "sessions-thumb": 0.1,
};

function sampled(rate: number) {
  return Math.random() < rate;
}

function imageSampleRate(surface?: string) {
  if (!surface) return SAMPLE.imageLoad;
  return IMAGE_SURFACE_SAMPLE[surface] ?? SAMPLE.imageLoad;
}

// ---------- 1. Image load timing -------------------------------------------

/** Inferred from the URL — what we asked Supabase render to negotiate. */
function detectFormatHint(url: string): "avif" | "webp" | "origin" {
  if (/[?&]format=avif/i.test(url) || /\.avif(\?|$)/i.test(url)) return "avif";
  if (/[?&]format=webp/i.test(url) || /\.webp(\?|$)/i.test(url)) return "webp";
  return "origin";
}

/** Pull resource timing for a finished image. Returns null if unavailable. */
function getResourceTiming(url: string): PerformanceResourceTiming | null {
  if (typeof performance === "undefined" || !performance.getEntriesByName) return null;
  const list = performance.getEntriesByName(url);
  // Prefer the latest resource entry; fall back to URL substring match if the
  // browser stores a slightly different normalized form.
  const last = list[list.length - 1] as PerformanceResourceTiming | undefined;
  if (last && last.initiatorType) return last;
  return null;
}

/** Coarse categories only: resource URLs may contain private paths or tokens. */
function imageResourceKind(
  raw: string,
): "private_storage" | "public_storage" | "local" | "remote" | "other" {
  try {
    const origin = typeof location !== "undefined" ? location.origin : "https://ilwirsports.app";
    const url = new URL(raw, origin);
    if (!["http:", "https:"].includes(url.protocol)) return "other";
    if (
      /\/storage\/v1\/(?:object|render\/image)\/(?:sign|authenticated)\//.test(url.pathname) ||
      url.pathname.includes("/gallery-media/")
    )
      return "private_storage";
    if (/\/storage\/v1\/(?:object|render\/image)\/public\//.test(url.pathname))
      return "public_storage";
    return url.origin === origin ? "local" : "remote";
  } catch {
    return "other";
  }
}

export function logImageLoad(args: {
  url: string;
  ms: number;
  width?: number;
  cached?: boolean;
  surface?: string;
}) {
  const rate = imageSampleRate(args.surface);
  if (!sampled(rate)) return;
  const timing = getResourceTiming(args.url);
  // transferSize === 0 with a non-zero decodedBodySize is the canonical
  // browser signal for a cache (memory or disk) hit per Resource Timing L3.
  const cacheHit = timing && timing.transferSize === 0 && (timing.decodedBodySize ?? 0) > 0;
  track("perf.image_load", {
    surface: args.surface ?? "unknown",
    // Look up the original resource above, but never emit its URL, credentials,
    // token query, fragment, or object path to buffers/subscribers/persistence.
    resource_kind: imageResourceKind(args.url),
    ms: Math.round(args.ms),
    width: args.width,
    format: detectFormatHint(args.url),
    cached: cacheHit ?? args.cached ?? false,
    transfer_size: timing?.transferSize,
    encoded_size: timing?.encodedBodySize,
    decoded_size: timing?.decodedBodySize,
    protocol: timing?.nextHopProtocol,
    sample_rate: rate,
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
          virt_ratio: v && v.total > 0 ? Number((v.rendered / v.total).toFixed(3)) : undefined,
        });
      }
    };
  }, [surface]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------- 3. Tab-to-frame timing ----------------------------------------

// Only coarse, non-sensitive tab pairs are observable. In particular, do not
// carry a worship or private-detail source into the next public route event.
const TAB_PATHS = new Set(["/", "/sessions", "/clubs", "/store", "/profile"]);
const MAX_TAB_SWITCH_MS = 15_000;
type PendingTab = {
  from: string;
  to: string;
  t0: number;
  frame: number | null;
  timeout: number | null;
};
let pendingTab: PendingTab | null = null;

function clearPendingTab(sample = pendingTab) {
  if (!sample) return;
  if (sample.frame !== null) cancelAnimationFrame(sample.frame);
  if (sample.timeout !== null) window.clearTimeout(sample.timeout);
  sample.frame = null;
  sample.timeout = null;
  if (pendingTab === sample) pendingTab = null;
}

/** Call from a tab Link's onClick to mark the next same-document navigation. */
export function markTabSwitchStart(to: string) {
  if (typeof window === "undefined" || typeof performance === "undefined") return;
  clearPendingTab();
  const from = window.location.pathname;
  if (
    document.visibilityState === "hidden" ||
    from === to ||
    !TAB_PATHS.has(from) ||
    !TAB_PATHS.has(to)
  )
    return;
  const sample: PendingTab = { from, to, t0: performance.now(), frame: null, timeout: null };
  pendingTab = sample;
  sample.timeout = window.setTimeout(() => clearPendingTab(sample), MAX_TAB_SWITCH_MS);
}

/**
 * Mount once at the router root. Measures click -> first animation-frame callback
 * after the destination route is idle and committed. rAF runs BEFORE paint, so
 * this is a route-to-frame proxy, not paint timing, TTI, INP or a Core Web Vital.
 *
 * Keep the legacy event name for the existing consent/sampling pipeline.
 * Versioned metadata lets readers separate old pre-frame timings from this
 * corrected measurement instead of mixing incompatible histories.
 */
export function useTabSwitchTti() {
  const { path, status } = useRouterState({
    select: (state) => ({ path: state.location.pathname, status: state.status }),
  });
  useEffect(() => {
    const onPageHide = () => clearPendingTab();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") clearPendingTab();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      clearPendingTab();
    };
  }, []);

  useEffect(() => {
    const sample = pendingTab;
    if (!sample) return;
    if (path !== sample.to) {
      // A redirect or navigation elsewhere must not attach this click to a
      // later unrelated visit of the original destination.
      if (path !== sample.from) clearPendingTab(sample);
      return;
    }
    if (status !== "idle") return;
    if (
      document.visibilityState === "hidden" ||
      performance.now() - sample.t0 > MAX_TAB_SWITCH_MS
    ) {
      clearPendingTab(sample);
      return;
    }
    sample.frame = requestAnimationFrame(() => {
      if (pendingTab !== sample) return;
      const ms = performance.now() - sample.t0;
      clearPendingTab(sample);
      if (
        document.visibilityState === "hidden" ||
        window.location.pathname !== sample.to ||
        ms < 0 ||
        ms > MAX_TAB_SWITCH_MS ||
        !sampled(SAMPLE.tabSwitch)
      )
        return;
      track("perf.tab_switch_tti", {
        from: sample.from,
        to: sample.to,
        ms: Math.round(ms),
        measurement: "route_to_next_frame",
        measurement_version: 2,
      });
    });
    return () => clearPendingTab(sample);
  }, [path, status]);
}
