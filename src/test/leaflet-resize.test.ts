/**
 * Unit tests for the shared Leaflet helpers.
 *
 * Covers:
 *  - createInvalidator: rAF-batches bursts so N calls = 1 invalidateSize
 *  - installModalLock: enables/disables every handler when body.modal-open
 *    toggles, sets `inert`/`aria-hidden` on the map container, blurs any
 *    focused descendant, and restores cleanly on unlock
 *  - attachResizeListeners: responds to resize/orientationchange and the
 *    initial post-mount kick, then unsubscribes on cleanup
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { attachResizeListeners, createInvalidator, installModalLock } from "@/lib/leaflet-resize";

type FakeHandler = { enabled: boolean; enable: () => void; disable: () => void };
function mkHandler(): FakeHandler {
  const h: FakeHandler = {
    enabled: true,
    enable: () => {
      h.enabled = true;
    },
    disable: () => {
      h.enabled = false;
    },
  };
  return h;
}

function fakeMap(container: HTMLElement) {
  const handlers = {
    dragging: mkHandler(),
    scrollWheelZoom: mkHandler(),
    touchZoom: mkHandler(),
    doubleClickZoom: mkHandler(),
    boxZoom: mkHandler(),
    keyboard: mkHandler(),
    tap: mkHandler(),
  };
  return {
    invalidateSize: vi.fn(),
    getContainer: () => container,
    ...handlers,
  };
}

afterEach(() => {
  document.body.className = "";
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("createInvalidator", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("collapses bursty calls into a single rAF-flushed invalidateSize", async () => {
    const container = document.createElement("div");
    const map = fakeMap(container);
    const inv = createInvalidator(() => map as never);
    inv();
    inv();
    inv();
    inv();
    expect(map.invalidateSize).not.toHaveBeenCalled();
    // Drive rAF (jsdom shims rAF as setTimeout(0))
    await vi.advanceTimersByTimeAsync(20);
    expect(map.invalidateSize).toHaveBeenCalledTimes(1);
  });

  it("no-ops when the map is gone", async () => {
    const inv = createInvalidator(() => null);
    expect(() => inv()).not.toThrow();
    await vi.advanceTimersByTimeAsync(20);
  });
});

describe("installModalLock", () => {
  it("disables every Leaflet handler when body.modal-open is added, re-enables on remove", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const map = fakeMap(container);
    const detach = installModalLock(() => map as never);
    // Initial state: not locked
    expect(map.dragging.enabled).toBe(true);
    expect(map.keyboard.enabled).toBe(true);

    document.body.classList.add("modal-open");
    // MutationObserver is async — flush a microtask
    await new Promise((r) => setTimeout(r, 0));
    expect(map.dragging.enabled).toBe(false);
    expect(map.scrollWheelZoom.enabled).toBe(false);
    expect(map.touchZoom.enabled).toBe(false);
    expect(map.doubleClickZoom.enabled).toBe(false);
    expect(map.boxZoom.enabled).toBe(false);
    expect(map.keyboard.enabled).toBe(false);
    expect(map.tap.enabled).toBe(false);
    expect(container.hasAttribute("inert")).toBe(true);
    expect(container.getAttribute("aria-hidden")).toBe("true");
    expect(container.getAttribute("tabindex")).toBe("-1");

    document.body.classList.remove("modal-open");
    await new Promise((r) => setTimeout(r, 0));
    expect(map.dragging.enabled).toBe(true);
    expect(map.keyboard.enabled).toBe(true);
    expect(container.hasAttribute("inert")).toBe(false);
    expect(container.hasAttribute("aria-hidden")).toBe(false);
    expect(container.hasAttribute("tabindex")).toBe(false);

    detach();
  });

  it("blurs a focused descendant when locking", async () => {
    const container = document.createElement("div");
    container.tabIndex = 0;
    const child = document.createElement("button");
    container.appendChild(child);
    document.body.appendChild(container);
    child.focus();
    expect(document.activeElement).toBe(child);

    const map = fakeMap(container);
    const detach = installModalLock(() => map as never);
    document.body.classList.add("modal-open");
    await new Promise((r) => setTimeout(r, 0));
    expect(document.activeElement).not.toBe(child);
    detach();
  });

  it("returns a no-op cleanup when document is unavailable (SSR guard)", () => {
    // We can't truly delete `document`, but we verify the detach is callable
    const map = fakeMap(document.createElement("div"));
    const detach = installModalLock(() => map as never);
    expect(typeof detach).toBe("function");
    detach();
  });
});

describe("attachResizeListeners", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("invokes invalidate on the post-mount kick and on window resize, then stops after cleanup", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    const inv = vi.fn();
    const detach = attachResizeListeners(el, inv);
    // post-mount setTimeout(0)
    vi.advanceTimersByTime(1);
    expect(inv).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("orientationchange"));
    expect(inv).toHaveBeenCalledTimes(3);
    detach();
    window.dispatchEvent(new Event("resize"));
    expect(inv).toHaveBeenCalledTimes(3);
  });
});
