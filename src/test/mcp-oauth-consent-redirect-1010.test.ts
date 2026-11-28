/**
 * 2026-10-10 — MCP connector "Connection request failed — Redirect blocked: unsafe protocol".
 *
 * Root cause: /.lovable/oauth/consent `loader` did `throw redirect({ href })` for an
 * already-consented authorization. TanStack Router's resolveRedirect only allows
 * http/https/mailto/tel, so a desktop MCP client whose registered callback uses a
 * custom scheme (WorkBuddy: `workbuddy-ai://…/oauth/callback`) was blocked before the
 * browser ever followed it. Live evidence: auth.oauth_authorizations row
 * yfrdhnshz5if… (WorkBuddy AI, scheme workbuddy-ai, status approved, 2026-10-08 18:43Z).
 *
 * Fix: the OAuth redirect target is handed to the browser (window.location.assign),
 * never to the router; only schemes registered by the client are followed, and
 * script-capable schemes are refused.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createRouter, createRootRoute, createMemoryHistory, redirect } from "@tanstack/react-router";
import { classifyOAuthCallback, isFollowableOAuthRedirect } from "@/lib/oauth-consent-redirect";

const SRC = readFileSync("src/routes/[.]lovable.oauth.consent.tsx", "utf8");
const WB = "workbuddy-ai://workbuddy/mcp/custom-mcp%3Ailwirsports/oauth/callback?code=abc&state=xyz";

describe("MCP OAuth consent redirect", () => {
  it("reproduces the root cause: the router blocks custom-scheme redirects", () => {
    const router = createRouter({
      routeTree: createRootRoute(),
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    expect(() => router.resolveRedirect(redirect({ href: WB }))).toThrow(/unsafe protocol/);
  });

  it("the consent route never routes the OAuth callback through the router", () => {
    expect(SRC).not.toMatch(/redirect\(\{\s*href/);
    expect(SRC).toMatch(/followOAuthRedirect\(/);
  });

  it("follows custom-scheme, loopback and https callbacks", () => {
    expect(isFollowableOAuthRedirect(WB)).toBe(true);
    expect(isFollowableOAuthRedirect("http://127.0.0.1:51595/mcp/oauth/callback?code=a")).toBe(true);
    expect(isFollowableOAuthRedirect("https://claude.ai/api/mcp/auth_callback?code=a")).toBe(true);
  });

  it("refuses script-capable or malformed targets", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///C:/Windows/win.ini",
      "blob:https://x/1",
      "//evil.example/cb",
      "not a url",
      "",
    ]) {
      expect(isFollowableOAuthRedirect(bad), bad).toBe(false);
    }
  });
});

describe("R118 single OAuth callback and consent lifecycle", () => {
  it("distinguishes successful, rejected and ambiguous callbacks", () => {
    expect(classifyOAuthCallback(WB)).toBe("approved");
    expect(classifyOAuthCallback("https://claude.ai/api/mcp/auth_callback?error=access_denied&state=xyz")).toBe("denied");
    for (const target of [undefined, "", "javascript:alert(1)", "https://example.test/cb", "https://example.test/cb?code=", "https://example.test/cb?code=a&code=b", "https://example.test/cb?code=a&error=access_denied", "https://example.test/cb?error=x&error=y"]) {
      expect(classifyOAuthCallback(target)).toBe("invalid");
    }
  });
  it("lets ILWIR follow the SDK callback exactly once and keys the loader by authorization ID", () => {
    expect(SRC).toContain("loaderDeps: ({ search }) => ({ authorizationId: search.authorization_id })");
    expect(SRC).toContain("ns.approveAuthorization(authorization_id, { skipBrowserRedirect: true })");
    expect(SRC).toContain("ns.denyAuthorization(authorization_id, { skipBrowserRedirect: true })");
    expect(SRC).not.toContain("ILWIR is connected.");
    expect(SRC).toContain("data.authorization_id !== authorizationId");
  });
});