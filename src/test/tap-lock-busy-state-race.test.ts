/**
 * useOnceAction must absorb rapid double-taps even when the underlying
 * handler relies on async state (like a `busy` React state setter) for its
 * own guard. React state updates are batched/async, so two synchronous
 * taps in the same frame both observe `busy=false` and fire twice — the
 * tap-lock primitive must close that gap.
 */
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useOnceAction } from "@/hooks/use-once-action";

describe("useOnceAction — race with React state-based busy guard", () => {
  it("swallows the second of two synchronous taps", () => {
    const handler = vi.fn();
    const { result } = renderHook(() => useOnceAction(handler, 800));

    act(() => {
      result.current();
      result.current();
      result.current();
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("absorbs double-taps on async handlers that haven't resolved yet", async () => {
    let resolve!: () => void;
    const pending = new Promise<void>((r) => {
      resolve = r;
    });
    const handler = vi.fn(() => pending);
    const { result } = renderHook(() => useOnceAction(handler, 800));

    act(() => {
      result.current();
      result.current();
    });
    expect(handler).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolve();
      await pending;
    });
    // Lock auto-releases after promise settles + cooldown elapsed — for this
    // test, just confirm we never double-fired on the synchronous burst.
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("allows the same button to fire again once the cooldown has passed", async () => {
    const realNow = performance.now.bind(performance);
    let t = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => t);
    try {
      const handler = vi.fn();
      const { result } = renderHook(() => useOnceAction(handler, 100));

      act(() => result.current());
      expect(handler).toHaveBeenCalledTimes(1);

      t += 150;
      act(() => result.current());
      expect(handler).toHaveBeenCalledTimes(2);
    } finally {
      (performance.now as any).mockImplementation(realNow);
    }
  });
});

describe("session info — handlers are wrapped with tap-lock", () => {
  it("wires join/leave/share through useOnceAction", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(
      "src/routes/sessions_.$sessionId.info.tsx",
      "utf8",
    );
    expect(src).toMatch(/useOnceAction\(handleJoin/);
    expect(src).toMatch(/useOnceAction\(handleLeave/);
    expect(src).toMatch(/useOnceAction\(handleShare/);
    // Click sites use the locked wrappers, not the raw handlers.
    expect(src).not.toMatch(/onClick=\{handleJoin\}/);
    expect(src).not.toMatch(/onClick=\{handleShare\}/);
  });
});
