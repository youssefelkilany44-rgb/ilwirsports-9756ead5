import type { ToolContext } from "@lovable.dev/mcp-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as adminModule from "@/lib/mcp/tools/_admin";
import seoRouteAudit from "@/lib/mcp/tools/seo-route-audit";
import siteAdsenseReadiness, { TRUST_PAGE_PATHS } from "@/lib/mcp/tools/site-adsense-readiness";

const state = vi.hoisted(() => ({
  isStaff: true,
  fetchCalls: [] as string[],
  auditRows: [] as Array<Record<string, unknown>>,
  publishedArticles: [] as Array<Record<string, unknown>>,
  readinessScore: 78,
}));

vi.mock("@/lib/admin-articles.functions", () => ({
  buildReadinessReport: vi.fn(async () => ({
    score: state.readinessScore,
    verdict: state.readinessScore >= 60 ? "ok" : "block",
    valid: state.readinessScore >= 60,
    blockers: [],
  })),
}));

function makeCtx(authenticated = true, userId = "staff-1"): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getToken: () => (authenticated ? "staff-token" : ""),
    getUserId: () => (authenticated ? userId : null),
  } as unknown as ToolContext;
}

function installMocks() {
  vi.spyOn(adminModule, "supabaseForUser").mockReturnValue({
    rpc: vi.fn(async (_fn: string, params: { _role: string }) => ({
      data: state.isStaff && params._role === "admin",
      error: null,
    })),
  } as never);

  const mockDb = {
    from: (table: string) => {
      if (table === "articles") {
        return {
          select: () => ({
            eq: () => ({
              limit: async () => ({
                data: state.publishedArticles,
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "store_audit_log") {
        return {
          insert: async (row: Record<string, unknown>) => {
            state.auditRows.push(row);
            return { error: null };
          },
        };
      }
      return {};
    },
  };
  vi.spyOn(adminModule, "supabaseServiceRole").mockReturnValue(mockDb as never);

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    state.fetchCalls.push(url);

    if (url === "https://ilwirsports.app/ads.txt") {
      return new Response("google.com, pub-8601180242474373, DIRECT, f08c47fec0942fa0\n", {
        status: 200,
      });
    }
    if (url === "https://ilwirsports.app/robots.txt") {
      return new Response(
        "User-agent: *\nAllow: /\n\nUser-agent: Mediapartners-Google\nAllow: /\nDisallow: /admin\n",
        { status: 200 },
      );
    }
    if (TRUST_PAGE_PATHS.some((p) => url === `https://ilwirsports.app${p}`)) {
      const path = new URL(url).pathname;
      return new Response(
        `<!doctype html><html><head><title>${path} · ILWIR SPORTS</title><meta name="description" content="Official trust page for ${path}"><link rel="canonical" href="${url}"><meta name="robots" content="index,follow"><meta name="google-adsense-account" content="ca-pub-8601180242474373"><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373"></script><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebPage","name":"${path}"}</script></head><body><h1>${path}</h1><p>Real verified legal and editorial policy text for players and hosts in Malaysia.</p></body></html>`,
        { status: 200 },
      );
    }
    return new Response(
      `<!doctype html><html><head><title>ILWIR SPORTS</title><meta name="description" content="Find sports sessions and leagues"><link rel="canonical" href="${url}"><meta name="robots" content="index,follow"><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8601180242474373"></script><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization"},{"@type":"SportsOrganization"}]}</script></head><body><main><h1>Play together</h1><p>Book verified sessions in Kuala Lumpur and Singapore.</p></main></body></html>`,
      { status: 200 },
    );
  });
}

describe("Spec 022 T060 (FR-029): seo_route_audit and site_adsense_readiness", () => {
  beforeEach(() => {
    state.isStaff = true;
    state.fetchCalls = [];
    state.auditRows = [];
    state.readinessScore = 78;
    state.publishedArticles = Array.from({ length: 16 }, (_, idx) => ({
      id: `art-${idx + 1}`,
      slug: `guide-${idx + 1}`,
      title: `Guide ${idx + 1}`,
      body_md: "Grounded article content",
      status: "published",
      metadata: {
        readiness_score: 78,
        sources: [{ claim: "KL sessions count", source: "sessions table" }],
      },
    }));
    installMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refuses player (non-staff) callers on both seo_route_audit and site_adsense_readiness", async () => {
    state.isStaff = false;
    const playerCtx = makeCtx(true, "player-1");

    const seoDenied: any = await (seoRouteAudit as any).handler(
      { url: "https://ilwirsports.app/about", reason: "Check SEO metadata on about page" },
      playerCtx,
    );
    expect(seoDenied.isError).toBe(true);
    expect(seoDenied.structuredContent.error.code).toBe("forbidden");

    const adsDenied: any = await (siteAdsenseReadiness as any).handler(
      { reason: "Check AdSense review readiness" },
      playerCtx,
    );
    expect(adsDenied.isError).toBe(true);
    expect(adsDenied.structuredContent.error.code).toBe("forbidden");
    expect(state.fetchCalls).toHaveLength(0);
    expect(state.auditRows).toHaveLength(0);
  });

  it.each([
    "https://evil.example.com/about",
    "http://ilwirsports.app/about",
    "http://169.254.169.254/latest/meta-data",
    "https://ilwirsports.app.evil.com/about",
    "//evil.com/about",
    "file:///etc/passwd",
  ])("blocks SSRF attempt %s with ssrf_blocked before calling fetch", async (maliciousUrl) => {
    const res: any = await (seoRouteAudit as any).handler(
      { url: maliciousUrl, reason: "Audit external or non-HTTPS URL" },
      makeCtx(true, "staff-1"),
    );

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("ssrf_blocked");
    expect(state.fetchCalls).toHaveLength(0);
    expect(state.auditRows).toHaveLength(0);
  });

  it("audits allow-listed https://ilwirsports.app URLs and writes an audit row", async () => {
    const res: any = await (seoRouteAudit as any).handler(
      {
        urls: ["https://ilwirsports.app/", "/about"],
        reason: "Audit homepage and about page before AdSense review",
      },
      makeCtx(true, "staff-1"),
    );

    expect(res.isError).toBeFalsy();
    const audit = res.structuredContent.seo_route_audit;
    expect(audit.audited_count).toBe(2);
    expect(audit.routes[0]).toMatchObject({
      url: "https://ilwirsports.app/",
      status: 200,
      ok: true,
      title: "ILWIR SPORTS",
      meta_description: "Find sports sessions and leagues",
      canonical: "https://ilwirsports.app/",
      robots: "index,follow",
      noindex: false,
      json_ld_types: ["Organization", "SportsOrganization"],
    });
    expect(audit.routes[0].word_count).toBeGreaterThan(5);
    expect(audit.routes[0].adsense.has_loader_script).toBe(true);
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]).toMatchObject({
      actor: "staff-1",
      action: "mcp.seo_route_audit",
      entity: "seo_audit",
    });
  });

  it("site_adsense_readiness verifies ads.txt, robots.txt Mediapartners-Google, 7 trust pages, loader, and >= 15 qualified articles", async () => {
    const res: any = await (siteAdsenseReadiness as any).handler(
      { reason: "Verify AdSense site review readiness gates" },
      makeCtx(true, "staff-1"),
    );

    expect(res.isError).toBeFalsy();
    const readiness = res.structuredContent.adsense_readiness;
    expect(readiness.ready).toBe(true);
    expect(readiness.ads_txt.ok).toBe(true);
    expect(readiness.robots_txt.mediapartners_google_allowed).toBe(true);
    expect(readiness.trust_pages.ok).toBe(true);
    expect(readiness.trust_pages.pages).toHaveLength(7);
    expect(readiness.adsense_loader.ok).toBe(true);
    expect(readiness.articles.ok).toBe(true);
    expect(readiness.articles.qualified_count).toBe(16);
    expect(state.auditRows).toHaveLength(1);
    expect(state.auditRows[0]).toMatchObject({
      actor: "staff-1",
      action: "mcp.site_adsense_readiness",
      entity: "adsense_readiness",
    });

    // Negative control: fewer than 15 articles with sources/readiness >= 60 marks ready = false
    state.publishedArticles = state.publishedArticles.slice(0, 10);
    const notReadyRes: any = await (siteAdsenseReadiness as any).handler(
      { reason: "Re-check readiness with only 10 articles" },
      makeCtx(true, "staff-1"),
    );
    expect(notReadyRes.structuredContent.adsense_readiness.ready).toBe(false);
    expect(notReadyRes.structuredContent.adsense_readiness.articles.ok).toBe(false);
  });
});
