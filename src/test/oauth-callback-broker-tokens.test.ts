/**
 * Phase D v4 A-01 — "Google Sign-In Didn't Complete / We couldn't establish a
 * session" on ilwirsports.app (owner phone, Android Chrome, 2026-10-07).
 *
 * Live probe against production (scripts/_cb-probe.mjs, real QA session):
 *   /auth/callback#access_token=…&refresh_token=…            -> /login?oauth_error=no_session
 *   /auth/callback#access_token=…&refresh_token=…&expires_in&token_type -> signed in
 *   /auth/callback?access_token=…&refresh_token=…            -> /login?oauth_error=no_session
 * supabase-js only auto-detects the full implicit-grant shape; the broker's
 * two-token shape must be installed by the callback itself.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readCallbackTokens, scrubCallbackUrl } from "@/lib/oauth-callback-tokens";

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln";

describe("readCallbackTokens", () => {
  it("reads broker tokens from the fragment", () => {
    expect(readCallbackTokens(`https://ilwirsports.app/auth/callback#access_token=${JWT}&refresh_token=r1`)).toEqual({
      access_token: JWT,
      refresh_token: "r1",
    });
  });
  it("reads broker tokens from the query string", () => {
    expect(readCallbackTokens(`https://ilwirsports.app/auth/callback?next=%2Fstore&access_token=${JWT}&refresh_token=r2`)).toEqual({
      access_token: JWT,
      refresh_token: "r2",
    });
  });
  it("ignores PKCE codes, errors and junk tokens", () => {
    expect(readCallbackTokens("https://ilwirsports.app/auth/callback?code=abc")).toBeNull();
    expect(readCallbackTokens("https://ilwirsports.app/auth/callback?error=access_denied")).toBeNull();
    expect(readCallbackTokens("https://ilwirsports.app/auth/callback#access_token=notajwt&refresh_token=r")).toBeNull();
    expect(readCallbackTokens(`https://ilwirsports.app/auth/callback#access_token=${JWT}`)).toBeNull();
  });
  it("scrubs tokens from the address bar but keeps next", () => {
    const clean = scrubCallbackUrl(`https://ilwirsports.app/auth/callback?next=%2Fstore&access_token=${JWT}&refresh_token=r#access_token=${JWT}`);
    expect(clean).toBe("/auth/callback?next=%2Fstore");
  });
});

describe("/auth/callback installs broker tokens before waiting for a session", () => {
  const src = readFileSync(path.join(process.cwd(), "src/routes/auth.callback.tsx"), "utf8");
  it("calls setSession with the URL tokens before waitForOAuthSession", () => {
    const set = src.indexOf("supabase.auth.setSession(brokerTokens)");
    // T032b passes a budget as a 2nd argument, so match the call by regex.
    const wait = src.search(/waitForOAuthSession\(\s*supabase\.auth\b/);
    expect(wait).toBeGreaterThan(0);
    expect(set).toBeGreaterThan(0);
    expect(set).toBeLessThan(wait);
  });
  it("scrubs tokens from history before anything else can read the URL", () => {
    expect(src.indexOf("scrubCallbackUrl(window.location.href)")).toBeLessThan(src.indexOf("supabase.auth.setSession(brokerTokens)"));
  });
  it("reports a no-session bounce with diagnostics (no token values)", () => {
    expect(src).toContain('message: "no session after OAuth redirect"');
    expect(src).not.toMatch(/context:\s*\{[^}]*access_token/);
  });
});
