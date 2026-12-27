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
  /** Absolute https URL of the card image. */
  image: string;
  imageAlt: string;
  /** Defaults: image/jpeg 1200x630 (the original card shape). */
  imageType?: string;
  imageWidth?: number;
  imageHeight?: number;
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
      imageType: "image/webp",
      imageWidth: 1600,
      imageHeight: 2000,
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
    `<meta property="og:image:type" content="${card.imageType ?? "image/jpeg"}">`,
    `<meta property="og:image:width" content="${card.imageWidth ?? 1200}">`,
    `<meta property="og:image:height" content="${card.imageHeight ?? 630}">`,
    `<meta property="og:image:alt" content="${imageAlt}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${image}">`,
    `<meta name="twitter:image:alt" content="${imageAlt}">`,
    "</head><body>",
    `<p><a href="${escapeHtmlAttr(canonical)}">${title}</a></p>`,
    "</body></html>",
  ].join("\n");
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
      location: new URL(link.target, url.origin).toString(),
      "cache-control": cacheControl,
    },
  });
}
