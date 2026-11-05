// @vitest-environment happy-dom
/**
 * 029 T040 / FR-007 — one effective owner of the keyboard inset.
 *
 * Regression this pins: `useKeyboardInset` was mounted in both `__root` and the
 * gallery album sheet. Each mount installed its own listeners and each unmount
 * unconditionally wrote `--kb-inset: 0px`, so closing the sheet zeroed a
 * keyboard that was still open on the screen underneath.
 *
 * The fix is reference counting plus a native ownership marker. These tests
 * drive the real hook and the real CSS variable; nothing is stubbed except the
 * visualViewport geometry the platform would provide.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";
import {
  __resetKeyboardInsetForTests,
  useKeyboardInset,
} from "@/hooks/use-keyboard-inset";

const root = () => document.documentElement;
const inset = () => root().style.getPropertyValue("--kb-inset");

/** Minimal visualViewport stand-in with controllable geometry. */
function installViewport(height: number, offsetTop = 0) {
  const listeners = new Map<string, Set<() => void>>();
  const vv = {
    height,
    offsetTop,
    addEventListener: (type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      listeners.get(type)?.delete(fn);
    },
  };
  Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
  return {
    vv,
    setHeight(next: number) {
      vv.height = next;
      listeners.get("resize")?.forEach((fn) => fn());
    },
    listenerCount() {
      return [...listeners.values()].reduce((n, set) => n + set.size, 0);
    },
  };
}

function Harness({ id }: { id: string }) {
  useKeyboardInset();
  return <div data-testid={id} />;
}

/** Flush the rAF the hook schedules. */
const flush = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

beforeEach(() => {
  __resetKeyboardInsetForTests();
  root().style.removeProperty("--kb-inset");
  delete root().dataset.kbOpen;
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true, writable: true });
});

afterEach(() => {
  cleanup();
  __resetKeyboardInsetForTests();
  vi.restoreAllMocks();
});

describe("029 keyboard inset ownership", () => {
  it("installs exactly one listener set no matter how many components mount", async () => {
    const viewport = installViewport(800);
    render(
      <>
        <Harness id="root-owner" />
        <Harness id="sheet-owner" />
      </>,
    );
    await flush();

    // Two mounts, but only one resize + one scroll listener.
    expect(viewport.listenerCount()).toBe(2);

    // The keyboard opens.
    window.innerHeight = 800;
    viewport.setHeight(500);
    await flush();
    expect(inset()).toBe("300px");
    expect(root().dataset.kbOpen).toBe("true");
  });

  it("does not zero a live keyboard when one of two owners unmounts", async () => {
    const viewport = installViewport(800);
    const view = render(
      <>
        <Harness id="root-owner" />
        <Harness id="sheet-owner" />
      </>,
    );
    await flush();

    viewport.setHeight(500);
    await flush();
    expect(inset()).toBe("300px");

    // The gallery sheet closes while the keyboard is still up.
    view.rerender(<Harness id="root-owner" />);
    await flush();

    // Regression: this used to become 0px.
    expect(inset()).toBe("300px");
    expect(root().dataset.kbOpen).toBe("true");
  });

  it("clears the variable only on the final unmount", async () => {
    const viewport = installViewport(800);
    const view = render(
      <>
        <Harness id="root-owner" />
        <Harness id="sheet-owner" />
      </>,
    );
    await flush();
    viewport.setHeight(500);
    await flush();

    view.unmount();
    await flush();
    expect(inset()).toBe("0px");
    expect(root().dataset.kbOpen).toBeUndefined();
  });

  it("tracks focus changes and viewport resize, then settles back to zero", async () => {
    const viewport = installViewport(800);
    render(<Harness id="root-owner" />);
    await flush();
    expect(inset()).toBe("0px");

    viewport.setHeight(540);
    await flush();
    expect(inset()).toBe("260px");

    // Slight drift (browser chrome) still reads as an open keyboard.
    viewport.setHeight(548);
    await flush();
    expect(inset()).toBe("252px");

    viewport.setHeight(800);
    await flush();
    expect(inset()).toBe("0px");
    expect(root().dataset.kbOpen).toBe("false");
  });

  it("defers to the native bridge while it owns the value", async () => {
    const viewport = installViewport(800);
    render(<Harness id="root-owner" />);
    await flush();

    // Native claims ownership and writes an exact height.
    root().dataset.kbOwner = "native";
    root().style.setProperty("--kb-inset", "312px");

    // A visualViewport event must not overwrite the native value.
    viewport.setHeight(500);
    await flush();
    expect(inset()).toBe("312px");

    // Nor may the web unmount clear it while native still owns it.
    cleanup();
    await flush();
    expect(inset()).toBe("312px");

    // Once native releases, the web hook resumes control.
    delete root().dataset.kbOwner;
    render(<Harness id="root-owner" />);
    await flush();
    viewport.setHeight(800);
    await flush();
    expect(inset()).toBe("0px");
  });

  it("survives a double mount/unmount cycle without leaking listeners", async () => {
    const viewport = installViewport(800);
    const first = render(<Harness id="a" />);
    await flush();
    first.unmount();
    await flush();

    const second = render(<Harness id="b" />);
    await flush();
    viewport.setHeight(500);
    await flush();
    expect(inset()).toBe("300px");

    second.unmount();
    await flush();
    expect(inset()).toBe("0px");
    // No listener may survive the last unmount.
    expect(viewport.listenerCount()).toBe(0);
  });
});
