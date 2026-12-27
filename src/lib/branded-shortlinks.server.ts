// Branded short links: clean marketing paths (ilwirsports.app/25-duas) that
// send humans to the full target with the campaign UTM baked in server-side.
// Handled in the Worker before any SSR so the response is instant, and so the
// shared link stays short while analytics still see the campaign parameters.
//
// Crawler-aware: known social fetchers (WhatsApp, Facebook, X, Telegram,
// LinkedIn) do not get the 302. They get a tiny static HTML page - zero SSR,
// no data reads - carrying the exact og/twitter tags of the target page, with
// og:url pointing at the short link itself so no fetcher follows a canonical
// back to the slow SSR page. This is the standard social-card pattern; the
// tags below must stay byte-identical to the product page's tags.
//
// The redirect target's query holds only tracking params, so crawlers that do
// follow it land on the same Worker-cached product HTML as the bare URL
// (see product-html-cache.server.ts).

type SocialCard = {
  title: string;
  description: string;
  /** Absolute https URL of the 1200x630 JPEG. */
  image: string;
  imageAlt: string;
};

type BrandedShortlink = {
  target: string;
  social: SocialCard;
};

export const BRANDED_SHORTLINKS: Record<string, BrandedShortlink> = {
  "/25-duas": {
    target:
      "/product/25-quranic-duas-for-kids-easy-to-master" +
      "?utm_source=whatsapp&utm_medium=group&utm_campaign=duas_launch",
    social: {
      title: "25 Qur’anic Duas for Kids – Free Easy-to-Memorise PDF",
      description:
        "Free 30-page Qur’anic dua PDF with Arabic, Easy Read, meanings, " +
        "five levels and 3-2-1 memory practice for kids and beginners.",
      image: "https://mvsmlwgemeyhdeaecimf.supabase.co/storage/v1/object/public/store-assets/products/af7fc8ea-duas-promo-1600x2000.webp",
      imageAlt: "25 Qur’anic Duas for Kids — Easy to Master (Free PDF)",
    },
  },
};

// Substring match on the User-Agent, case-insensitive. Known social fetchers
// only; a normal browser must never see the static card.
const SOCIAL_FETCHER_UA = /whatsapp|facebookexternalhit|twitterbot|telegrambot|linkedinbot/i;

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function socialCardHtml(url: URL, path: string, card: SocialCard): string {
  const canonical = `${url.origin}${path}`;
  const title = escapeHtmlAttr(card.title);
  const description = escapeHtmlAttr(card.description);
  const image = escapeHtmlAttr(card.image);
  const imageAlt = escapeHtmlAttr(card.imageAlt);
  return [
    "<!doctype html>",
    '<html lang="en"><head>',
    '<meta charset="utf-8">',
    `<title>${title}</title>`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonical)}">`,
    '<meta property="og:type" content="product">',
    '<meta property="og:site_name" content="ILWIR Store">',
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:secure_url" content="${image}">`,
    '<meta property="og:image:type" content="image/jpeg">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    `<meta property="og:image:alt" content="${imageAlt}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${image}">`,
    `<meta name="twitter:image:alt" content="${imageAlt}">`,
    "</head><body>",
    `<p><a href="${escapeHtmlAttr(canonical)}">${title}</a></p>`,
    "</body></html>",
  ].join("\n");
}

// Short-link click IDs that prove the click came from a channel: Facebook
// appends fbclid to outbound clicks, Google gclid, TikTok ttclid.
const CLICK_ID_SOURCE: Array<[param: string, source: string]> = [
  ["fbclid", "facebook"],
  ["gclid", "google"],
  ["ttclid", "tiktok"],
];

// Referer hostnames that prove the click came from a social channel (the
// Facebook in-app browser strips referers on some paths, so click IDs above
// win when both exist).
const REFERER_SOURCE: Array<[pattern: RegExp, source: string]> = [
  [/(^|\.)(l\.|lm\.)?facebook\.com$/i, "facebook"],
  [/(^|\.)(l\.)?instagram\.com$/i, "instagram"],
  [/(^|\.)t\.co$/i, "twitter"],
];

function refererHostname(request: Request): string {
  try {
    return new URL(request.headers.get("referer") ?? "").hostname;
  } catch {
    return "";
  }
}

// Resolve the redirect target for one request. The baked-in UTM tags describe
// the link's home channel (WhatsApp groups); they must not misattribute clicks
// that provably came from somewhere else (D-CRISP: the /25-duas slug is
// shared on Facebook too, and facebook traffic was landing as utm_source=
// whatsapp). Precedence:
//   1. An explicit utm_source on the short-link URL wins - the sharer tagged
//      it themselves, so the whole incoming query passes through unchanged.
//   2. A click ID (fbclid/gclid/ttclid) or a social Referer overrides only
//      utm_source/utm_medium; the campaign tag stays.
//   3. Otherwise the baked-in tags stand (the WhatsApp default).
function resolveRedirectTarget(link: BrandedShortlink, url: URL, request: Request): string {
  const target = new URL(link.target, url.origin);
  if (url.searchParams.get("utm_source")) {
    return `${target.origin}${target.pathname}${url.search}`;
  }
  let source: string | null = null;
  for (const [param, src] of CLICK_ID_SOURCE) {
    if (url.searchParams.has(param)) {
      source = src;
      target.searchParams.set(param, url.searchParams.get(param)!);
    }
  }
  if (!source) {
    const host = refererHostname(request);
    for (const [pattern, src] of REFERER_SOURCE) {
      if (pattern.test(host)) {
        source = src;
        break;
      }
    }
  }
  if (source) {
    target.searchParams.set("utm_source", source);
    target.searchParams.set("utm_medium", "social");
  }
  const query = target.searchParams.toString();
  return `${target.origin}${target.pathname}${query ? `?${query}` : ""}`;
}

export function brandedShortlinkRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  const link = BRANDED_SHORTLINKS[url.pathname];
  if (!link) return null;
  // Short edge/browser cache so a pre-launch change propagates fast.
  const cacheControl = "public, max-age=300";
  if (SOCIAL_FETCHER_UA.test(request.headers.get("user-agent") ?? "")) {
    return new Response(socialCardHtml(url, url.pathname, link.social), {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": cacheControl,
      },
    });
  }
  return new Response(null, {
    status: 302,
    headers: {
      location: resolveRedirectTarget(link, url, request),
      "cache-control": cacheControl,
    },
  });
}
