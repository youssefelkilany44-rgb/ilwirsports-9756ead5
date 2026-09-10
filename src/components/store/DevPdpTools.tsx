/**
 * Dev-only PDP tooling:
 *  - useDevNow(): returns a ticking `now` that can be time-warped or pinned
 *    to any IANA timezone via a floating control (bottom-right on the PDP).
 *  - reportPdpPerf() + DevPdpDebugPanel: collects hero load time, lazy
 *    gallery load times, and image decode times and renders a compact panel.
 *
 * These diagnostics are NEVER part of a customer surface. They require BOTH a
 * development build AND the explicit opt-in flag `VITE_ENABLE_PDP_DEV_TOOLS`,
 * so the shared preview a shopper or tester buys from carries zero overlays,
 * debug chips or test buttons. The public hooks return no-op / real-clock
 * values whenever the tooling is off, so callers stay identical.
 */
import { useEffect, useSyncExternalStore, useState } from "react";

/** Explicit opt-in: dev build alone is not enough to show customer-facing UI. */
export const PDP_DEV_TOOLS_ENABLED: boolean =
  import.meta.env.DEV && import.meta.env['VITE_ENABLE_PDP_DEV_TOOLS'] === "true";

// ---------------- Time simulation ----------------

type TimeState = {
  /** offset in ms added to Date.now(); 0 = real time */
  offsetMs: number;
  /** IANA tz for the label preview panel (display-only, does not affect countdowns which are UTC-based) */
  tz: string;
};

let timeState: TimeState = { offsetMs: 0, tz: "UTC" };
const timeListeners = new Set<() => void>();

function emitTime() {
  for (const l of timeListeners) l();
}

export function getDevOffsetMs(): number {
  return PDP_DEV_TOOLS_ENABLED ? timeState.offsetMs : 0;
}
export function setDevOffsetMs(ms: number) {
  timeState = { ...timeState, offsetMs: ms };
  emitTime();
}
export function setDevTz(tz: string) {
  timeState = { ...timeState, tz };
  emitTime();
}

/**
 * Returns a `now` value that ticks every second and honors the dev
 * time-warp offset. In production this is just `Date.now()` refreshed on a
 * 1s interval.
 */
export function useDevNow(enabled: boolean = true): number {
  const [now, setNow] = useState<number>(() => Date.now() + getDevOffsetMs());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now() + getDevOffsetMs());
    tick();
    const t = window.setInterval(tick, 1_000);
    if (!PDP_DEV_TOOLS_ENABLED) return () => window.clearInterval(t);
    const unsub = subscribeDevTime(tick);
    return () => {
      window.clearInterval(t);
      unsub();
    };
  }, [enabled]);
  return now;
}

function subscribeDevTime(fn: () => void): () => void {
  timeListeners.add(fn);
  return () => timeListeners.delete(fn) as unknown as void;
}

// ---------------- Perf metrics ----------------

export type PdpPerfEvent =
  | { kind: "hero"; ms: number; naturalWidth: number }
  | { kind: "lazy"; ms: number; url: string }
  | { kind: "decode"; ms: number; url: string };

const perfEvents: PdpPerfEvent[] = [];
const perfListeners = new Set<() => void>();

export function reportPdpPerf(e: PdpPerfEvent) {
  if (!PDP_DEV_TOOLS_ENABLED) return;
  perfEvents.push(e);
  if (perfEvents.length > 200) perfEvents.shift();
  for (const l of perfListeners) l();
}

function subscribePerf(fn: () => void): () => void {
  perfListeners.add(fn);
  return () => perfListeners.delete(fn) as unknown as void;
}

function getPerfSnapshot(): PdpPerfEvent[] {
  return perfEvents;
}
function getServerPerfSnapshot(): PdpPerfEvent[] {
  return [];
}

// ---------------- Panel ----------------

export function DevPdpDebugPanel() {
  if (!PDP_DEV_TOOLS_ENABLED) return null;
  const events = useSyncExternalStore(subscribePerf, getPerfSnapshot, getServerPerfSnapshot);
  // Starts collapsed: expanded, this panel sat directly on top of the sticky
  // "Buy now" bar in the dev/preview build and swallowed the tap. The preview
  // is the surface the owner and testers actually buy from, so the debug tool
  // must never be the thing standing between them and checkout.
  const [open, setOpen] = useState<boolean>(false);
  const [offsetHours, setOffsetHours] = useState<number>(0);

  const hero = events.find((e) => e.kind === "hero") as
    | Extract<PdpPerfEvent, { kind: "hero" }>
    | undefined;
  const lazy = events.filter((e) => e.kind === "lazy") as Array<
    Extract<PdpPerfEvent, { kind: "lazy" }>
  >;
  const decodes = events.filter((e) => e.kind === "decode") as Array<
    Extract<PdpPerfEvent, { kind: "decode" }>
  >;
  const avg = (arr: number[]) =>
    arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : 0;

  const now = new Date(Date.now() + getDevOffsetMs());
  const tzLabel = (() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: timeState.tz,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      }).format(now);
    } catch {
      return "invalid tz";
    }
  })();

  return (
    <div
      style={{
        position: "fixed",
        right: 12,
        // Clear of the sticky purchase bar + bottom nav.
        bottom: "calc(env(safe-area-inset-bottom, 0px) + 168px)",
        zIndex: 40,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 11,
        color: "#e6e6e6",
        background: "rgba(10,10,14,0.92)",
        border: "1px solid rgba(255,193,7,0.35)",
        borderRadius: 10,
        padding: open ? 10 : 4,
        maxWidth: 320,
        pointerEvents: "auto",
      }}
      data-testid="dev-pdp-debug"
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <b style={{ color: "#ffd166" }}>PDP dev tools</b>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{ background: "transparent", color: "#ffd166", border: "none", cursor: "pointer" }}
        >
          {open ? "hide" : "show"}
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 6, display: "grid", gap: 6 }}>
          <div>
            <div style={{ opacity: 0.7 }}>Perf</div>
            <div>hero: {hero ? `${hero.ms}ms (${hero.naturalWidth}px)` : "—"}</div>
            <div>
              lazy gallery: {lazy.length} imgs · avg {avg(lazy.map((e) => e.ms))}ms
            </div>
            <div>
              decode: {decodes.length} samples · avg {avg(decodes.map((e) => e.ms))}ms
            </div>
          </div>
          <div>
            <div style={{ opacity: 0.7 }}>Time warp (offset hours)</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="range"
                min={-72}
                max={72 * 7}
                step={1}
                value={offsetHours}
                onChange={(e) => {
                  const h = Number(e.target.value);
                  setOffsetHours(h);
                  setDevOffsetMs(h * 3600_000);
                }}
                style={{ flex: 1 }}
              />
              <span style={{ minWidth: 40, textAlign: "right" }}>{offsetHours}h</span>
            </div>
          </div>
          <div>
            <div style={{ opacity: 0.7 }}>Preview timezone</div>
            <select
              defaultValue={timeState.tz}
              onChange={(e) => setDevTz(e.target.value)}
              style={{
                width: "100%",
                background: "#111",
                color: "#e6e6e6",
                border: "1px solid #333",
                padding: 4,
              }}
            >
              {[
                "UTC",
                "Asia/Kuala_Lumpur",
                "Asia/Jakarta",
                "Asia/Tokyo",
                "Europe/London",
                "Europe/Berlin",
                "America/New_York",
                "America/Los_Angeles",
                "Australia/Sydney",
                "Pacific/Kiritimati",
                "Pacific/Pago_Pago",
              ].map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
            <div style={{ marginTop: 4, opacity: 0.85 }}>{tzLabel}</div>
          </div>
        </div>
      )}
    </div>
  );
}
