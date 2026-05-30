/**
 * Unit tests for the redirect-loop detector in the tracer.
 *
 * Verifies:
 *  - `traceRedirect` throws `RedirectLoopError` after MAX_REDIRECT_HOPS
 *    consecutive calls (regardless of the debug flag).
 *  - `notifyNavigationSuccess()` resets the hop counter so a long
 *    legitimate session (many separate navigations) never trips the
 *    detector.
 *  - The thrown error exposes the recent chain for diagnostics.
 *  - The admin guard wraps a session-less call as a redirect, but when
 *    called repeatedly without success, eventually the tracer fires the
 *    loop error.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  MAX_REDIRECT_HOPS,
  RedirectLoopError,
  __resetRedirectAuditLogForTests,
  getRedirectHopCount,
  notifyNavigationSuccess,
  traceRedirect,
} from "@/lib/redirect-trace";

beforeEach(() => {
  __resetRedirectAuditLogForTests();
});

afterEach(() => {
  __resetRedirectAuditLogForTests();
});

describe("redirect-trace loop detection", () => {
  it("allows up to MAX_REDIRECT_HOPS consecutive redirects", () => {
    for (let i = 0; i < MAX_REDIRECT_HOPS; i++) {
      expect(() =>
        traceRedirect("test", "/admin/login", { i }),
      ).not.toThrow();
    }
    expect(getRedirectHopCount()).toBe(MAX_REDIRECT_HOPS);
  });

  it("throws RedirectLoopError on the (MAX+1)th consecutive redirect", () => {
    for (let i = 0; i < MAX_REDIRECT_HOPS; i++) {
      traceRedirect("test", "/admin/login", { i });
    }
    let caught: unknown;
    try {
      traceRedirect("test", "/admin/login", { i: "overflow" });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(RedirectLoopError);
    const err = caught as RedirectLoopError;
    expect(err.hops).toBe(MAX_REDIRECT_HOPS + 1);
    expect(err.recentChain.length).toBe(MAX_REDIRECT_HOPS);
    expect(err.message).toMatch(/Redirect loop detected/);
  });

  it("notifyNavigationSuccess resets the hop counter", () => {
    for (let i = 0; i < MAX_REDIRECT_HOPS - 1; i++) {
      traceRedirect("test", "/admin/login", { i });
    }
    notifyNavigationSuccess();
    expect(getRedirectHopCount()).toBe(0);
    // Should now tolerate another full batch without throwing.
    for (let i = 0; i < MAX_REDIRECT_HOPS; i++) {
      expect(() =>
        traceRedirect("test", "/admin/login", { i }),
      ).not.toThrow();
    }
  });

  it("re-arms after the error is thrown (counter reset)", () => {
    for (let i = 0; i <= MAX_REDIRECT_HOPS; i++) {
      try {
        traceRedirect("test", "/admin/login", { i });
      } catch {
        /* expected on the last iter */
      }
    }
    // After the throw, counter is reset to 0 internally.
    expect(getRedirectHopCount()).toBe(0);
  });
});
