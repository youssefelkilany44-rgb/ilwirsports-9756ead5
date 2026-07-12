/**
 * Shared helpers for safely re-syncing Leaflet maps with their container,
 * and for fully locking/unlocking user input when a modal is open.
 *
 * `createInvalidator` collapses bursty resize/visibility events into one
 * rAF-batched `invalidateSize` call, so ResizeObserver storms (e.g. from
 * sheet animations or device rotation) cost ~one layout per frame.
 *
 * `installModalLock` watches `body.modal-open` (set by PremiumSheet) and
 * disables every Leaflet input handler — drag, scroll-wheel, touch-zoom,
 * box-zoom, double-click zoom, keyboard, tap — so trackpad gestures and
 * stylus drags can't reach the map under the overlay. CSS already kills
 * pointer-events; this is belt-and-braces for browsers/edge cases where
 * the wheel event still bubbles to the leaflet handlers.
 */
import type * as LeafletNS from "leaflet";

export function createInvalidator(getMap: () => LeafletNS.Map | null) {
  let pending = 0;
  const flush = () => {
    pending = 0;
    const map = getMap();
    if (!map) return;
    try {
      map.invalidateSize(false);
    } catch {
      /* unmounted */
    }
  };
  return () => {
    if (pending) return;
    pending =
      typeof requestAnimationFrame !== "undefined"
        ? requestAnimationFrame(flush)
        : (setTimeout(flush, 16) as unknown as number);
  };
}

const HANDLERS = [
  "dragging",
  "scrollWheelZoom",
  "touchZoom",
  "doubleClickZoom",
  "boxZoom",
  "keyboard",
  "tap",
] as const;

export function installModalLock(getMap: () => LeafletNS.Map | null) {
  if (typeof document === "undefined") return () => {};
  const apply = () => {
    const map = getMap();
    if (!map) return;
    const activeContainer = (
      map as unknown as { getContainer?: () => HTMLElement }
    ).getContainer?.();
    // Foreground maps in a nested-over-PremiumSheet flow opt out of the
    // freeze by carrying `.leaflet-active` (see styles.css z-scale).
    if (activeContainer?.classList.contains("leaflet-active")) return;
    const locked = document.body.classList.contains("modal-open");
    for (const h of HANDLERS) {
      const handler = (
        map as unknown as Record<string, { enable?: () => void; disable?: () => void } | undefined>
      )[h];
      if (!handler) continue;
      try {
        locked ? handler.disable?.() : handler.enable?.();
      } catch {
        /* */
      }
    }
    // Belt-and-braces keyboard focus lock: mark the map container as
    // `inert` (removes from tab order + suppresses all input/focus) and
    // blur any focused descendant so arrow-key panning can't fire while
    // a sheet is open. Without this, Leaflet's keyboard handler being
    // disabled still allows tab-focus on .leaflet-container itself.
    try {
      const container = (map as unknown as { getContainer?: () => HTMLElement }).getContainer?.();
      if (container) {
        if (locked) {
          container.setAttribute("inert", "");
          container.setAttribute("aria-hidden", "true");
          container.setAttribute("tabindex", "-1");
          const focused = document.activeElement as HTMLElement | null;
          if (focused && container.contains(focused)) focused.blur();
        } else {
          container.removeAttribute("inert");
          container.removeAttribute("aria-hidden");
          container.removeAttribute("tabindex");
        }
      }
    } catch {
      /* container missing */
    }
  };
  apply();
  const obs = new MutationObserver(apply);
  obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  return () => obs.disconnect();
}

export function attachResizeListeners(el: HTMLElement | null, invalidate: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const ro =
    el && typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => invalidate()) : null;
  if (ro && el) ro.observe(el);
  const onVis = () => {
    if (!document.hidden) invalidate();
  };
  window.addEventListener("resize", invalidate, { passive: true });
  window.addEventListener("orientationchange", invalidate, { passive: true });
  document.addEventListener("visibilitychange", onVis);
  const kick = window.setTimeout(invalidate, 0);
  return () => {
    window.clearTimeout(kick);
    ro?.disconnect();
    window.removeEventListener("resize", invalidate);
    window.removeEventListener("orientationchange", invalidate);
    document.removeEventListener("visibilitychange", onVis);
  };
}
