import { describe, expect, it } from "vitest";
import { BRANDED_SHORTLINKS, brandedShortlinkRedirect } from "@/lib/branded-shortlinks.server";

const BASE = "https://ilwirsports.app/25-duas";

function req(ua?: string): Request {
  return new Request(BASE, ua ? { headers: { "user-agent": ua } } : undefined);
}

// `referer` is a forbidden header name, so the Request constructor strips it
// in this environment. brandedShortlinkRedirect only reads method/url/headers,
// so a stub carries it.
function reqWithReferer(referer: string): Request {
  return { method: "GET", url: BASE, headers: new Headers({ referer }) } as unknown as Request;
}

describe("brandedShortlinkRedirect", () => {
  it("302s normal browsers to the product page with the campaign UTM baked in", () => {
    const res = brandedShortlinkRedirect(
      new Request(BASE, {
        headers: {
          "user-agent":
            "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
        },
      }),
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(302);
    expect(res!.headers.get("location")).toBe(
      "https://ilwirsports.app/product/25-quranic-duas-for-kids-easy-to-master" +
        "?utm_source=whatsapp&utm_medium=group&utm_campaign=duas_launch",
    );
  });

  it("serves known social fetchers a static card with no redirect", async () => {
    for (const ua of [
      "WhatsApp/2.26.3.82 A",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "Twitterbot/1.0",
      "TelegramBot (like TwitterBot)",
      "LinkedInBot/1.0",
    ]) {
      const res = brandedShortlinkRedirect(req(ua));
      expect(res!.status).toBe(200);
      expect(res!.headers.get("content-type")).toContain("text/html");
      expect(res!.headers.get("location")).toBeNull();
      const html = await res!.text();
      expect(html).toContain('<meta property="og:title" content="25 Qur’anic Duas for Kids');
      expect(html).toContain('<meta property="og:url" content="https://ilwirsports.app/25-duas">');
      expect(html).toContain(
        '<meta property="og:image" content="https://mvsmlwgemeyhdeaecimf.supabase.co/storage/v1/object/public/store-assets/products/af7fc8ea-duas-promo-1600x2000.webp">',
      );
      expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    }
  });

  it("matches the path regardless of an incoming query string", () => {
    const res = brandedShortlinkRedirect(new Request(`${BASE}?ref=group2`));
    expect(res!.status).toBe(302);
    expect(res!.headers.get("location")).toContain("utm_campaign=duas_launch");
  });

  it("passes the whole query through when the sharer tagged the link themselves", () => {
    const res = brandedShortlinkRedirect(
      new Request(`${BASE}?utm_source=community&utm_medium=poster&utm_campaign=ramadan`),
    );
    expect(res!.headers.get("location")).toBe(
      "https://ilwirsports.app/product/25-quranic-duas-for-kids-easy-to-master" +
        "?utm_source=community&utm_medium=poster&utm_campaign=ramadan",
    );
  });

  it("reattributes facebook clicks (fbclid) instead of crediting whatsapp", () => {
    const res = brandedShortlinkRedirect(new Request(`${BASE}?fbclid=IwAR123abc`));
    const location = res!.headers.get("location")!;
    expect(location).toContain("utm_source=facebook");
    expect(location).toContain("utm_medium=social");
    expect(location).toContain("utm_campaign=duas_launch");
    expect(location).toContain("fbclid=IwAR123abc");
  });

  it("reattributes facebook referrers (in-app and web) instead of crediting whatsapp", () => {
    for (const referer of [
      "https://l.facebook.com/l.php?u=https%3A%2F%2Filwirsports.app%2F25-duas",
      "https://www.facebook.com/",
      "https://lm.facebook.com/",
    ]) {
      const res = brandedShortlinkRedirect(reqWithReferer(referer));
      const location = res!.headers.get("location")!;
      expect(location).toContain("utm_source=facebook");
      expect(location).toContain("utm_medium=social");
    }
  });

  it("reattributes instagram referrers instead of crediting whatsapp", () => {
    const res = brandedShortlinkRedirect(reqWithReferer("https://l.instagram.com/"));
    expect(res!.headers.get("location")).toContain("utm_source=instagram");
  });

  it("keeps the whatsapp default when the click has no channel signal", () => {
    const res = brandedShortlinkRedirect(
      reqWithReferer("https://www.google.com/search?q=duas"),
    );
    expect(res!.headers.get("location")).toContain("utm_source=whatsapp");
    expect(res!.headers.get("location")).toContain("utm_medium=group");
  });

  it("leaves every other path and method alone", () => {
    expect(brandedShortlinkRedirect(new Request("https://ilwirsports.app/25-dua"))).toBeNull();
    expect(brandedShortlinkRedirect(new Request("https://ilwirsports.app/"))).toBeNull();
    expect(brandedShortlinkRedirect(new Request(BASE, { method: "POST" }))).toBeNull();
  });

  it("keeps every target on the same origin with only tracking params", () => {
    for (const link of Object.values(BRANDED_SHORTLINKS)) {
      expect(link.target.startsWith("/")).toBe(true);
      const params = new URL(link.target, "https://ilwirsports.app").searchParams;
      for (const key of params.keys()) {
        expect(key.startsWith("utm_")).toBe(true);
      }
    }
  });

  it("keeps the card tags byte-identical to the live product page tags", async () => {
    const res = brandedShortlinkRedirect(req("WhatsApp/2.26.3.82 A"));
    const html = await res!.text();
    // Captured from the live product page on 2026-12-06 (must match exactly).
    expect(html).toContain(
      '<meta property="og:description" content="Free 30-page Qur’anic dua PDF with Arabic, Easy Read, meanings, five levels and 3-2-1 memory practice for kids and beginners.">',
    );
    expect(html).toContain('<meta property="og:type" content="product">');
    expect(html).toContain('<meta property="og:site_name" content="ILWIR Store">');
    expect(html).toContain(
      '<meta property="og:image:alt" content="25 Qur’anic Duas for Kids — Easy to Master (Free PDF)">',
    );
    expect(html).toContain('<meta property="og:image:type" content="image/jpeg">');
  });
});
