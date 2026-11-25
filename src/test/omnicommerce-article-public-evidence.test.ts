import { describe, it, expect, vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/mcp/tools/seo-route-audit", async (importOriginal) => await importOriginal());
import { observeArticlePublicEvidence } from "@/lib/article-public-evidence.server";
const url = "https://ilwirsports.app/blog/kit-guide";
const html = (extra = "") =>
  `<html><head><title>Kit guide</title><meta name="description" content="Useful guide"><link rel="canonical" href="${url}"><script type="application/ld+json">{"@type":"Article"}</script>${extra}</head><body><h1>Kit guide</h1></body></html>`;
const sitemap = `<urlset><url><loc>${url}</loc></url></urlset>`;
const request = (page: string, xml = sitemap, status = 200, robots = "") =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.redirect).toBe("manual");
    return String(input) === url
      ? new Response(page, {
          status,
          headers: { "content-type": "text/html", "x-robots-tag": robots },
        })
      : new Response(xml, { headers: { "content-type": "application/xml" } });
  }) as unknown as typeof fetch;
describe("public article evidence", () => {
  it("requires actual page heading, canonical, schema, no noindex and child sitemap", async () => {
    expect(
      await observeArticlePublicEvidence("kit-guide", "Kit guide", request(html())),
    ).toMatchObject({
      verified: true,
      http_status: 200,
      sitemap_member: true,
      article_heading: true,
    });
  });
  it("does not mistake soft 404, redirect, robots, missing sitemap or malformed XML for publication", async () => {
    for (const fetcher of [
      request(html().replace("<h1>Kit guide</h1>", "<h1>Not found</h1>")),
      request(html(), sitemap, 302),
      request(html(), sitemap, 200, "noindex"),
      request(html(), "<urlset></urlset>"),
      request(html(), "<urlset>"),
    ]) {
      expect((await observeArticlePublicEvidence("kit-guide", "Kit guide", fetcher)).verified).toBe(
        false,
      );
    }
  });
  it("requires the exact first-publication hero reference when the policy supplies it", async () => {
    const hero = "https://ilwirsports.app/og/cards/padel.png";
    const missing = await observeArticlePublicEvidence("kit-guide", "Kit guide", request(html()), hero);
    expect(missing).toMatchObject({ verified: false, hero_observed: false });
    const page = html().replace("</body>", `<img src="${hero}" alt="Padel court"></body>`);
    expect(await observeArticlePublicEvidence("kit-guide", "Kit guide", request(page), hero))
      .toMatchObject({ verified: true, hero_observed: true });
    expect(await observeArticlePublicEvidence("kit-guide", "Kit guide", request(page), hero + "?changed=1"))
      .toMatchObject({ verified: false, hero_observed: false });
  });
  it("blocks arbitrary paths before making a network request", async () => {
    const fetcher = vi.fn();
    await expect(observeArticlePublicEvidence("../admin", "Kit guide", fetcher)).rejects.toThrow(
      "invalid_article_slug",
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
});
