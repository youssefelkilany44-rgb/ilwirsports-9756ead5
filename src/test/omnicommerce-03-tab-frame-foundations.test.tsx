// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

const state = vi.hoisted(() => ({
  path: "/",
  status: "idle" as "idle" | "pending",
  track: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ track: state.track }));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (value: unknown) => unknown }) =>
    select({
      location: { pathname: state.path },
      resolvedLocation: { pathname: state.path },
      status: state.status,
    }),
}));
import { markTabSwitchStart, useTabSwitchTti } from "@/lib/perf";

let now = 100,
  id = 0;
let frames = new Map<number, FrameRequestCallback>();
let hidden = false;
function navigate(path: string) {
  state.path = path;
  window.history.replaceState(null, "", path);
}
function frame(at: number) {
  now = at;
  const batch = [...frames.values()];
  frames.clear();
  act(() => batch.forEach((callback) => callback(at)));
}
beforeEach(() => {
  vi.useFakeTimers();
  now = 100;
  id = 0;
  hidden = false;
  frames = new Map();
  state.track.mockClear();
  state.status = "idle";
  navigate("/");
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    hidden ? "hidden" : "visible",
  );
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((callback: FrameRequestCallback) => {
      frames.set(++id, callback);
      return id;
    }),
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((handle: number) => {
      frames.delete(handle);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("tab-to-frame measurement lifecycle", () => {
  it("includes the wait for the next frame and labels the measurement separately from TTI or Web Vitals", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    now = 140;
    navigate("/store");
    hook.rerender();
    expect(state.track).not.toHaveBeenCalled();
    frame(185);
    expect(state.track).toHaveBeenCalledOnce();
    expect(state.track).toHaveBeenCalledWith("perf.tab_switch_tti", {
      from: "/",
      to: "/store",
      ms: 85,
      measurement: "route_to_next_frame",
      measurement_version: 2,
    });
  });

  it("waits for router idle rather than measuring the pending destination", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    navigate("/store");
    state.status = "pending";
    hook.rerender();
    frame(130);
    expect(state.track).not.toHaveBeenCalled();
    state.status = "idle";
    now = 180;
    hook.rerender();
    frame(200);
    expect(state.track).toHaveBeenCalledWith(
      "perf.tab_switch_tti",
      expect.objectContaining({ ms: 100 }),
    );
  });

  it("cancels a queued callback when the route changes before its frame", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    navigate("/store");
    hook.rerender();
    navigate("/profile");
    hook.rerender();
    frame(200);
    expect(state.track).not.toHaveBeenCalled();
  });

  it("replaces an earlier click and never emits its stale queued frame", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    navigate("/store");
    hook.rerender();
    now = 150;
    markTabSwitchStart("/sessions");
    frame(180);
    expect(state.track).not.toHaveBeenCalled();
    navigate("/sessions");
    hook.rerender();
    frame(220);
    expect(state.track).toHaveBeenCalledOnce();
    expect(state.track).toHaveBeenCalledWith(
      "perf.tab_switch_tti",
      expect.objectContaining({ from: "/store", to: "/sessions", ms: 70 }),
    );
  });

  it("clears an abandoned navigation instead of attributing a later visit", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    navigate("/profile");
    hook.rerender();
    navigate("/store");
    hook.rerender();
    frame(220);
    expect(state.track).not.toHaveBeenCalled();
  });

  it("cancels pending and scheduled measurements on unmount", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    navigate("/store");
    hook.rerender();
    hook.unmount();
    frame(220);
    expect(state.track).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });

  it("drops stale attempts and same-route clicks", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/");
    hook.rerender();
    frame(110);
    expect(state.track).not.toHaveBeenCalled();
    markTabSwitchStart("/store");
    now = 30100;
    navigate("/store");
    hook.rerender();
    frame(30120);
    expect(state.track).not.toHaveBeenCalled();
  });

  it.each(["/deen", "/deen/prayers", "/chats/private-thread", "/orders/private-order"])(
    "does not capture a sensitive source %s",
    (from) => {
      navigate(from);
      const hook = renderHook(useTabSwitchTti);
      markTabSwitchStart("/store");
      navigate("/store");
      hook.rerender();
      frame(220);
      expect(state.track).not.toHaveBeenCalled();
    },
  );

  it("clears pending measurements on backgrounding and page exit", () => {
    const hook = renderHook(useTabSwitchTti);
    markTabSwitchStart("/store");
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    hidden = false;
    navigate("/store");
    hook.rerender();
    frame(220);
    expect(state.track).not.toHaveBeenCalled();
    markTabSwitchStart("/sessions");
    window.dispatchEvent(new Event("pagehide"));
    navigate("/sessions");
    hook.rerender();
    frame(240);
    expect(state.track).not.toHaveBeenCalled();
  });
});
