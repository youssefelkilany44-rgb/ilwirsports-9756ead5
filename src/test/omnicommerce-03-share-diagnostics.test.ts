// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import QRCode from "qrcode";
import { inspectShareHead, checkShare } from "@/lib/store/share-diagnostics.server";
import {
  shareCanonical,
  shareDestinations,
  shareImageProbeUrl,
  shareInputSchema,
} from "@/lib/store/share-contract";
const input = { kind: "product" as const, slug: "real-product", campaign: "launch" };
const url = "https://ilwirsports.app/product/real-product",
  image = "https://ilwirsports.app/store/real.png";
const html = (extra = "", img = image) =>
  `<!doctype html><html><head><link rel="canonical" href="${url}"><meta property="og:title" content="Real &amp; tested"><meta property="og:description" content="A > B"><meta property="og:url" content="${url}"><meta property="og:type" content="product"><meta property="og:image" content="${img}"><meta property="og:image:secure_url" content="${img}"><meta property="og:image:type" content="image/png"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}"><meta name="twitter:title" content="Real &amp; tested"><meta name="twitter:description" content="A > B">${extra}</head><body>body</body></html>`;
async function mockFetch(markup = html(), status = 200) {
  const png = await QRCode.toBuffer("fixture", { width: 128 });
  return vi.fn(async (u: string | URL | Request) =>
    String(u) === url
      ? new Response(markup, { status, headers: { "content-type": "text/html" } })
      : new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } }),
  );
}
describe("verified share diagnostics", () => {
  it("parses actual attributes without script/comment spoofing and handles escaped copy", () => {
    const tags = inspectShareHead(
      html(
        '<!-- <meta property="og:title" content="fake"> --><script>const x=\'<meta property="og:title" content="fake">\';</script>',
      ),
    );
    expect(tags["og:title"]).toEqual(["Real & tested"]);
    expect(tags["og:description"]).toEqual(["A > B"]);
  });
  it("rejects script-spoofed head closures and metadata, including truncated raw text", async () => {
    const scriptOnly = html()
      .replace("<head>", "<head><script>const payload='</head>")
      .replace("</head><body>", "';</script></head><body>");
    expect(inspectShareHead(scriptOnly)["og:title"]).toBeUndefined();
    const f = await mockFetch(scriptOnly);
    expect((await checkShare(input, true, undefined, f as typeof fetch)).verified).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
    const real = html(
      '<script>const payload="</head><meta property=og:title content=spoof>";</script>',
    );
    expect(inspectShareHead(real)["og:title"]).toEqual(["Real & tested"]);
    expect(inspectShareHead(html().replace("</head>", "<script>const x='</head>'"))).toEqual({});
  });
  it("does not treat metadata outside the explicit head as verified", async () => {
    const late = html().replace("</head><body>", "<body>").replace("<head>", "<head></head>");
    expect(inspectShareHead(late)["og:title"]).toBeUndefined();
    const f = await mockFetch(late);
    expect((await checkShare(input, true, undefined, f as typeof fetch)).links).toBeNull();
  });
  it("rejects unsupported and conflicting X-card values", async () => {
    for (const markup of [
      html().replace('content="summary_large_image"', 'content="not-a-card"'),
      html('<meta name="twitter:card" content="summary">'),
    ]) {
      const f = await mockFetch(markup);
      const r = await checkShare(input, true, undefined, f as typeof fetch);
      expect(r.verified).toBe(false);
      expect(r.links).toBeNull();
    }
  });
  it("rejects absent, different or conflicting X descriptions", async () => {
    for (const markup of [
      html().replace('<meta name="twitter:description" content="A > B">', ""),
      html().replace(
        'name="twitter:description" content="A > B"',
        'name="twitter:description" content="Different"',
      ),
      html('<meta name="twitter:description" content="Other">'),
    ]) {
      const f = await mockFetch(markup);
      const r = await checkShare(input, true, undefined, f as typeof fetch);
      expect(r.verified).toBe(false);
      expect(r.links).toBeNull();
    }
  });
  it("returns campaign and WhatsApp links only for eligible direct public metadata and image bytes", async () => {
    const f = await mockFetch();
    const result = await checkShare(input, true, undefined, f as typeof fetch);
    expect(result).toMatchObject({ verified: true, status: 200, imageStatus: 200, issues: [] });
    expect(result.links?.url).toBe(url + "?utm_source=ilwir&utm_medium=share&utm_campaign=launch");
    expect(decodeURIComponent(result.links!.whatsapp)).toContain("Real & tested");
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls[0][0]).toBe(url);
    expect(f).toHaveBeenCalledWith(
      url,
      expect.objectContaining({ redirect: "manual", credentials: "omit" }),
    );
  });
  it("never fetches a private draft or QA and refuses arbitrary image origins", async () => {
    const f = await mockFetch();
    expect((await checkShare(input, false, undefined, f as typeof fetch)).links).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(() => shareCanonical({ ...input, slug: "qa-test" })).toThrow();
    const evil = await mockFetch(html("", "https://evil.test/store/a.png"));
    const r = await checkShare(input, true, undefined, evil as typeof fetch);
    expect(r.links).toBeNull();
    expect(evil).toHaveBeenCalledTimes(1);
    for (const p of [
      "https://ilwirsports.app/downloads/a.png",
      "https://ilwirsports.app/store/a.png?token=secret",
      "https://ilwirsports.app.evil.test/store/a.png",
      "https://ilwirsports.app/store/%2e%2e/a.png",
    ])
      expect(shareImageProbeUrl(p)).toBeNull();
  });
  it("does not follow redirects or emit verified URLs for conflicting metadata or noindex", async () => {
    const redirect = await mockFetch(html(), 302);
    expect((await checkShare(input, true, undefined, redirect as typeof fetch)).verified).toBe(
      false,
    );
    expect(redirect).toHaveBeenCalledTimes(1);
    for (const extra of [
      '<meta property="og:image" content="https://ilwirsports.app/store/other.png">',
      '<meta name="robots" content="noindex,follow">',
      '<meta property="og:locale:alternate" name="robots" content="noindex">',
    ]) {
      const f = await mockFetch(html(extra));
      expect((await checkShare(input, true, undefined, f as typeof fetch)).links).toBeNull();
    }
    expect(shareInputSchema.safeParse({ ...input, campaign: "bad&token=1" }).success).toBe(false);
    expect(shareDestinations({ ...input, campaign: undefined }, "Real").canonical).toBe(url);
  });
});
