/**
 * Phase-5 hardening unit tests — CSRF token shape, timing-safe key
 * compare, sliding-window throttle, and cookie helpers.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  newCsrfToken,
  csrfCookie,
  verifyCsrf,
  readCookie,
  timingSafeEqualStr,
  rateLimit,
  callerKey,
  __resetRateLimit,
  DISPATCH_LIMIT,
} from "@/lib/seo-dispatch";

beforeEach(() => __resetRateLimit());

describe("CSRF helpers", () => {
  it("mints unique 64-hex tokens", () => {
    const a = newCsrfToken();
    const b = newCsrfToken();
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe(b);
  });

  it("cookie attributes are SameSite=Strict + Secure (no HttpOnly so UI can echo)", () => {
    const c = csrfCookie("abc");
    expect(c).toMatch(/SameSite=Strict/);
    expect(c).toMatch(/Secure/);
    expect(c).not.toMatch(/HttpOnly/i);
  });

  it("verifyCsrf rejects missing cookie, missing header, and mismatched values", () => {
    const tok = newCsrfToken();
    // happy-dom's Request strips `cookie` as a forbidden header, so we
    // forge a minimal Request-like object that exposes the same API.
    const mk = (cookie: string | null, header: string | null) =>
      ({
        headers: {
          get: (k: string) => (k === "cookie" ? cookie : k === "x-csrf-token" ? header : null),
        },
      }) as unknown as Request;

    expect(verifyCsrf(mk(null, tok)).ok).toBe(false);
    expect(verifyCsrf(mk(`seo_csrf=${tok}`, null)).ok).toBe(false);
    expect(verifyCsrf(mk(`seo_csrf=${tok}`, "deadbeef")).ok).toBe(false);
    expect(verifyCsrf(mk(`seo_csrf=${tok}`, tok)).ok).toBe(true);
  });

  it("readCookie parses multi-cookie headers", () => {
    expect(readCookie("a=1; seo_csrf=tok; b=2", "seo_csrf")).toBe("tok");
    expect(readCookie(null, "seo_csrf")).toBe(null);
  });
});

describe("timingSafeEqualStr", () => {
  it("matches identical strings only", () => {
    expect(timingSafeEqualStr("abc", "abc")).toBe(true);
    expect(timingSafeEqualStr("abc", "abd")).toBe(false);
    expect(timingSafeEqualStr("abc", "abcd")).toBe(false);
    expect(timingSafeEqualStr("", "")).toBe(true);
  });
});

describe("rateLimit sliding window", () => {
  it("allows up to DISPATCH_LIMIT then blocks with retryAfterMs", () => {
    const key = "k1";
    for (let i = 0; i < DISPATCH_LIMIT; i++) {
      expect(rateLimit(key).ok).toBe(true);
    }
    const blocked = rateLimit(key);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
  });

  it("recovers after the window passes (clock injected)", () => {
    const key = "k2";
    for (let i = 0; i < DISPATCH_LIMIT; i++) rateLimit(key, { now: 1000 });
    expect(rateLimit(key, { now: 1000 }).ok).toBe(false);
    expect(rateLimit(key, { now: 1000 + 61_000 }).ok).toBe(true);
  });

  it("keys are isolated per caller", () => {
    for (let i = 0; i < DISPATCH_LIMIT; i++) rateLimit("a");
    expect(rateLimit("a").ok).toBe(false);
    expect(rateLimit("b").ok).toBe(true);
  });
});

describe("callerKey", () => {
  it("prefers cf-connecting-ip, falls back to x-forwarded-for", () => {
    const mk = (h: Record<string, string>) =>
      ({ headers: { get: (k: string) => h[k.toLowerCase()] ?? null } }) as unknown as Request;
    expect(callerKey(mk({ "cf-connecting-ip": "1.2.3.4", cookie: "seo_csrf=tok1" }))).toContain(
      "1.2.3.4",
    );
    expect(callerKey(mk({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" }))).toContain("9.9.9.9");
  });
});
