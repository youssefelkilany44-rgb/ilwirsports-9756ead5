// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, type QueryKey } from "@tanstack/react-query";
import { startVisibleReconciliation } from "@/lib/realtime-invalidation";

const SESSION = "11111111-1111-4111-8111-111111111111";
const RECONCILE_MS = 15_000;
const expectedKeys: QueryKey[] = [
  ["host-dashboard", SESSION],
  ["session-lineup", SESSION],
  ["session-payments", SESSION],
  ["session-joined-participants", SESSION],
];

let visibilityDescriptor: PropertyDescriptor | undefined;

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  visibilityDescriptor = Object.getOwnPropertyDescriptor(document, "visibilityState");
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (visibilityDescriptor) {
    Object.defineProperty(document, "visibilityState", visibilityDescriptor);
  } else {
    Reflect.deleteProperty(document, "visibilityState");
  }
});

describe("028 visible realtime recovery", () => {
  it("bounds missed-event recovery to the active public and console query keys", async () => {
    const qc = new QueryClient();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const hostKeys = expectedKeys.slice(0, 2);
    const paymentKeys = expectedKeys.slice(2);
    const stopHost = startVisibleReconciliation(() => {
      for (const queryKey of hostKeys) void qc.invalidateQueries({ queryKey });
    }, RECONCILE_MS);
    const stopPayments = startVisibleReconciliation(() => {
      for (const queryKey of paymentKeys) void qc.invalidateQueries({ queryKey });
    }, RECONCILE_MS);

    await vi.advanceTimersByTimeAsync(RECONCILE_MS - 1);
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining(expectedKeys),
    );
    expect(invalidate).toHaveBeenCalledTimes(expectedKeys.length);

    invalidate.mockClear();
    setVisibility("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(RECONCILE_MS * 2);
    expect(invalidate).not.toHaveBeenCalled();

    setVisibility("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
      expect.arrayContaining(expectedKeys),
    );
    expect(invalidate).toHaveBeenCalledTimes(expectedKeys.length);

    stopHost();
    stopPayments();
    invalidate.mockClear();
    await vi.advanceTimersByTimeAsync(RECONCILE_MS * 2);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(invalidate).not.toHaveBeenCalled();
  });
});
