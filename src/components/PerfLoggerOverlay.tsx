import { useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import type { AnalyticsEvent } from "@/lib/analytics";

const FLAG_KEY = "ilwir.debug.perf";

export function isPerfDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

export function setPerfDebugEnabled(on: boolean) {
  if (typeof window === "undefined") return;
  try {
    if (on) localStorage.setItem(FLAG_KEY, "1");
    else localStorage.removeItem(FLAG_KEY);
    window.dispatchEvent(new CustomEvent("ilwir:perf-debug-toggle", { detail: on }));
  } catch {
    /* ignore */
  }
}

type FetchSample = { url: string; ms: number; ok: boolean };

/**
 * Real-time performance HUD. Toggle by setting
 *   localStorage.setItem("ilwir.debug.perf","1") + reload
 * or by calling setPerfDebugEnabled(true).
 *
 * Shows:
 *  - live FPS (rolling rAF window)
 *  - last route effect-to-frame interval (ms, a proxy before paint)
 *  - last tab-to-frame duration (version 2 perf.tab_switch_tti)
 *  - last scroll-FPS summary (from perf.scroll_fps)
 *  - last 3 fetch timings (from PerformanceObserver on resource entries)
 *  - slow-transition warning when render > 250ms
 */
export function PerfLoggerOverlay() {
  const [enabled, setEnabled] = useState(false);
  const [fps, setFps] = useState(0);
  const [routeMs, setRouteMs] = useState<number | null>(null);
  const [lastTabFrame, setLastTabFrame] = useState<{ to: string; ms: number } | null>(null);
  const [scrollFps, setScrollFps] = useState<{ avg: number; min: number } | null>(null);
  const [fetches, setFetches] = useState<FetchSample[]>([]);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const lastPath = useRef(path);

  // Toggle subscription
  useEffect(() => {
    setEnabled(isPerfDebugEnabled());
    const onToggle = (e: Event) => setEnabled(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener("ilwir:perf-debug-toggle", onToggle);
    return () => window.removeEventListener("ilwir:perf-debug-toggle", onToggle);
  }, []);

  // Two frame callbacks provide a scheduling interval, not proof of a paint.
  useEffect(() => {
    const changed = lastPath.current !== path;
    lastPath.current = path;
    if (!enabled || !changed) return;
    const started = performance.now();
    let secondFrame: number | null = null;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        setRouteMs(Math.round(performance.now() - started));
      });
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) cancelAnimationFrame(secondFrame);
    };
  }, [path, enabled]);

  // Live FPS via rAF, sampled every 500ms
  useEffect(() => {
    if (!enabled) return;
    let frames = 0;
    let last = performance.now();
    let raf = 0;
    let stopped = false;
    const tick = (t: number) => {
      frames += 1;
      if (t - last >= 500) {
        setFps(Math.round((frames * 1000) / (t - last)));
        frames = 0;
        last = t;
      }
      if (!stopped) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [enabled]);

  // Listen to existing analytics perf events
  useEffect(() => {
    if (!enabled) return;
    const onEvent = (e: Event) => {
      const evt = (e as CustomEvent<AnalyticsEvent>).detail;
      if (!evt?.name) return;
      if (evt.name === "perf.tab_switch_tti") {
        const p = evt.props as
          | { to?: string; ms?: number; measurement?: string; measurement_version?: number }
          | undefined;
        if (
          p?.measurement === "route_to_next_frame" &&
          p.measurement_version === 2 &&
          typeof p.ms === "number" &&
          Number.isFinite(p.ms) &&
          p.ms >= 0
        ) {
          setLastTabFrame({ to: String(p.to ?? ""), ms: p.ms });
        }
      } else if (evt.name === "perf.scroll_fps") {
        const p = evt.props as { avg_fps?: number; min_fps?: number } | undefined;
        if (p?.avg_fps != null && p?.min_fps != null) {
          setScrollFps({ avg: p.avg_fps, min: p.min_fps });
        }
      }
    };
    window.addEventListener("ilwir:analytics", onEvent);
    return () => window.removeEventListener("ilwir:analytics", onEvent);
  }, [enabled]);

  // Observe network resource timings (XHR/fetch)
  useEffect(() => {
    if (!enabled || typeof PerformanceObserver === "undefined") return;
    const obs = new PerformanceObserver((list) => {
      const samples: FetchSample[] = [];
      for (const e of list.getEntries() as PerformanceResourceTiming[]) {
        if (e.initiatorType !== "fetch" && e.initiatorType !== "xmlhttprequest") continue;
        const ms = Math.round(e.responseEnd - e.startTime);
        if (ms <= 0) continue;
        const u = new URL(e.name, location.origin);
        const label = `${u.pathname.split("/").slice(-2).join("/")}`;
        samples.push({ url: label, ms, ok: ms < 800 });
      }
      if (samples.length) {
        setFetches((prev) => [...samples, ...prev].slice(0, 4));
      }
    });
    try {
      obs.observe({ entryTypes: ["resource"] });
    } catch {
      /* ignore */
    }
    return () => obs.disconnect();
  }, [enabled]);

  if (!enabled) return null;

  const slow = routeMs != null && routeMs > 250;
  const lowFps = fps > 0 && fps < 45;

  return (
    <div
      className="fixed left-2 top-2 z-[9999] w-[220px] rounded-lg border border-border bg-card/95 p-2 font-mono text-[10px] leading-snug text-foreground shadow-lg backdrop-blur"
      style={{ pointerEvents: "auto" }}
    >
      <div className="mb-1 flex items-center justify-between">
        <span className="font-semibold uppercase tracking-wider text-muted-foreground">Perf</span>
        <button
          onClick={() => setPerfDebugEnabled(false)}
          className="text-muted-foreground hover:text-foreground"
          aria-label="Close perf overlay"
        >
          ×
        </button>
      </div>
      <Row label="FPS" value={`${fps}`} warn={lowFps} />
      <Row
        label="Route frame interval"
        value={routeMs != null ? `${routeMs}ms` : "—"}
        warn={slow}
      />
      <Row
        label="Tab to frame"
        value={lastTabFrame ? `${lastTabFrame.ms}ms → ${lastTabFrame.to}` : "—"}
        warn={!!lastTabFrame && lastTabFrame.ms > 350}
      />
      <Row
        label="Scroll fps"
        value={scrollFps ? `avg ${scrollFps.avg} / min ${scrollFps.min}` : "—"}
        warn={!!scrollFps && scrollFps.min < 30}
      />
      <div className="mt-1 border-t border-border/40 pt-1">
        <div className="mb-0.5 text-muted-foreground">Fetch</div>
        {fetches.length === 0 ? (
          <div className="text-muted-foreground">—</div>
        ) : (
          fetches.map((f, i) => (
            <div key={i} className="flex justify-between">
              <span className="truncate">{f.url}</span>
              <span className={f.ok ? "text-emerald-400" : "text-amber-400"}>{f.ms}ms</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={warn ? "text-amber-400" : "text-emerald-400"}>{value}</span>
    </div>
  );
}
