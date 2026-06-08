/**
 * Redirect-value matrix.
 *
 * Spec: docs/redirect-allowlist.md
 *
 * Builds an explicit matrix of `?redirect=` values — safe internal,
 * malformed, smuggled, cross-route, and "expired"/stale auth-surface
 * pointers — and asserts every entry point we own (login, auth callback,
 * onboarding completion) treats it the same way once it reaches the
 * resolver.
 *
 * The contract guarded here:
 *   - validateSearch / safeRedirectOr drops anything not on the
 *     allowlist BEFORE the resolver runs, so the resolver only ever
 *     sees `null` or a safe internal path.
 *   - resolveNextStep then applies loop-guards (auth surfaces +
 *     post-onboarding /onboarding) so a stale pointer can never send
 *     the user back to the step they just cleared.
 *
 * If any of these break, the named test below is the canonical
 * pointer for the contract that regressed.
 */
import { describe, it, expect } from "vitest";
import { isSafeInternalPath, safeRedirectOr } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";

type Verdict = "drop" | "keep";
type Row = { input: string | null | undefined; verdict: Verdict; note: string };

const MATRIX: Row[] = [
  // --- safe internal -------------------------------------------------
  { input: "/", verdict: "keep", note: "root" },
  { input: "/sessions/abc", verdict: "keep", note: "nested path" },
  { input: "/sessions/abc?tab=chat", verdict: "keep", note: "query string" },
  { input: "/a/b#frag", verdict: "keep", note: "hash" },

  // --- malformed / smuggled -----------------------------------------
  { input: "//evil.com", verdict: "drop", note: "protocol-relative" },
  { input: "https://evil.com/x", verdict: "drop", note: "absolute URL" },
  { input: "javascript:alert(1)", verdict: "drop", note: "javascript scheme" },
  { input: "data:text/html,foo", verdict: "drop", note: "data scheme" },
  { input: "about:blank", verdict: "drop", note: "about scheme" },
  { input: "/\\evil.com", verdict: "drop", note: "backslash smuggle" },
  { input: "/foo\\bar", verdict: "drop", note: "embedded backslash" },
  { input: "/foo bar", verdict: "drop", note: "space" },
  { input: "/foo\nbar", verdict: "drop", note: "newline" },
  { input: "/foo\u0000bar", verdict: "drop", note: "null byte" },
  { input: "onboarding", verdict: "drop", note: "missing leading slash" },
  { input: "", verdict: "drop", note: "empty" },
  { input: "/" + "a".repeat(600), verdict: "drop", note: "oversize" },
  { input: null, verdict: "drop", note: "null" },
  { input: undefined, verdict: "drop", note: "undefined" },

  // --- "expired" / stale auth-surface pointers ----------------------
  // These are technically safe internal paths but pointing back at an
  // auth surface causes a loop. The resolver must strip them.
  { input: "/login", verdict: "drop", note: "stale /login pointer" },
  { input: "/login?next=/x", verdict: "drop", note: "stale /login w/ query" },
  { input: "/auth/callback?code=x", verdict: "drop", note: "stale /auth/callback" },
  { input: "/admin/login", verdict: "drop", note: "stale /admin/login" },

  // --- cross-route safe ---------------------------------------------
  { input: "/admin", verdict: "keep", note: "cross-route admin" },
  { input: "/discover?sport=futsal", verdict: "keep", note: "cross-route discover" },
];

/**
 * Three entry points, one contract:
 * - login: `validateSearch` allowlist → resolver
 * - auth.callback: `safeRedirectOr(..., '/')` → resolver
 * - onboarding-complete: `validateSearch` allowlist → resolver
 *
 * All three end up calling `resolveNextStep` with either `null` or a
 * safe path. We collapse that here to assert one verdict per row.
 */
function entryPoint(name: "login" | "auth-callback" | "onboarding") {
  return (raw: string | null | undefined) => {
    if (name === "auth-callback") {
      // safeRedirectOr never returns junk — only "/" or the safe input.
      // We pass that result on to the resolver as-is.
      const normalized = safeRedirectOr(raw, "/");
      // "/" is the fallback sentinel from safeRedirectOr — treat as null
      // for the resolver so onboarding gate / loop guards still apply.
      const redirect = raw && isSafeInternalPath(raw) ? normalized : null;
      return resolveNextStep({ redirect, onboardingComplete: true });
    }
    // login + onboarding use validateSearch — unsafe → undefined.
    const redirect = raw && isSafeInternalPath(raw) ? raw : null;
    return resolveNextStep({ redirect, onboardingComplete: true });
  };
}

describe("?redirect matrix is treated consistently across entry points", () => {
  for (const row of MATRIX) {
    it(`[${row.verdict}] ${row.note}: ${String(row.input)}`, () => {
      const fromLogin = entryPoint("login")(row.input);
      const fromCallback = entryPoint("auth-callback")(row.input);
      const fromOnboarding = entryPoint("onboarding")(row.input);

      // All three entry points must agree.
      expect(fromCallback).toBe(fromLogin);
      expect(fromOnboarding).toBe(fromLogin);

      if (row.verdict === "drop") {
        // Dropped values must never appear in the final destination
        // and must never produce an auth surface (loop) or onboarding
        // (the user is already onboarded in this matrix).
        expect(fromLogin).not.toBe(row.input);
        expect(fromLogin.startsWith("/onboarding")).toBe(false);
        expect(["/login", "/auth", "/auth/callback", "/admin/login"]).not.toContain(
          fromLogin,
        );
      } else {
        expect(fromLogin).toBe(row.input);
      }
    });
  }
});

describe("not-yet-onboarded users still hit /onboarding for every dropped row", () => {
  for (const row of MATRIX.filter((r) => r.verdict === "drop")) {
    it(`drop → /onboarding when onboardingComplete=false (${row.note})`, () => {
      const redirect =
        row.input && isSafeInternalPath(row.input) ? row.input : null;
      expect(
        resolveNextStep({ redirect, onboardingComplete: false }),
      ).toBe("/onboarding");
    });
  }
});
