// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sessionAliasKind, premiumSessionAliasPath } from "@/lib/session-premium-route-alias";

const id = "246080c3-be24-47e6-81e2-5f83a8ca6875";
const slug = "run-it-back-5s-ok";
const detail = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
const preview = readFileSync("src/routes/session.$slug.tsx", "utf8");
const review = readFileSync("src/routes/sessions_.$sessionId.review.tsx", "utf8");
const callback = readFileSync("src/routes/auth.callback.tsx", "utf8");
const authGuard = readFileSync("src/integrations/supabase/previewAuthStorage.ts","utf8");

describe("Spec036 R216 premium session plural route alias", () => {
  it("preserves the UUID session detail and review authorities", () => {
    expect(sessionAliasKind(id)).toBe("uuid");
    expect(premiumSessionAliasPath(id)).toBeNull();
    expect(premiumSessionAliasPath(id, true)).toBeNull();
    expect(detail).toContain('requireAuthClient({');
    expect(detail).toContain('sessionSignInRedirect({');
    expect(detail).toContain('getSessionDetail');
  });
  it("recognizes only canonical safe slugs", () => {
    expect(sessionAliasKind(slug)).toBe("premium_slug");
    expect(premiumSessionAliasPath(slug)).toBe("/session/run-it-back-5s-ok");
    expect(premiumSessionAliasPath(slug,true)).toBe("/session/run-it-back-5s-ok/review");
    for (const value of ["", "a/b","../join","https://bad.example","%2fjoin","%252f","UPPERCASE","bad_underscore", "-leading","trailing-","a".repeat(162)]) {
      expect(sessionAliasKind(value)).toBe("invalid");
      expect(premiumSessionAliasPath(value)).toBeNull();
    }
  });
  it("redirects plural slug detail before the UUID auth-only branch", () => {
    const alias = detail.indexOf('sessionAliasKind(params.sessionId)');
    const auth = detail.indexOf('await requireAuthClient({');
    expect(alias).toBeGreaterThan(-1);
    expect(auth).toBeGreaterThan(alias);
    expect(detail).toContain('to: "/session/$slug"');
    expect(detail).toContain('params: { slug: params.sessionId }');
    expect(detail).toContain('search: (search as { invite?: string }');
  });
  it("keeps the invite in the login and canonical UUID redirect", () => {
    expect(preview).toContain('encodeURIComponent(invite)');
    expect(preview).toContain('stashDeepLink({ kind: "session", slug, href: returnPath })');
    expect(preview).toContain('search={invite ? { invite } : {}}');
    expect(preview).toContain('redirectPath={returnPath}');
    expect(callback).toContain('safeRedirectOr(');
    expect(callback).toContain('AUTH_CALLBACK_WATCHDOG_MS');
  });
  it("redirects plural slug review to public SSR reader before UUID lookup", () => {
    expect(review).toContain('sessionAliasKind(params.sessionId)');
    expect(review).toContain('to: "/session/$slug/review"');
    expect(review).toContain('search: search as never');
    expect(review.indexOf('beforeLoad: ({ params, search })')).toBeLessThan(review.indexOf('loader: async ({ params })'));
    expect(review).toContain('getRecapPublicData({ data: { session_id: params.sessionId } })');
  });
  it("restores the documented ABA broker protection lost by Lovable bot", () => {
    expect(authGuard).toContain("const revisions = new Map<string, number>()");
    expect(authGuard).toContain("revision(key) !== startedAt");
  });
});
