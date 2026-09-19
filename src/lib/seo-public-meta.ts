/**
 * Head builders for public SEO detail pages with full JSON-LD.
 *
 * Centralized so SportsClub / SportsEvent / Person / BreadcrumbList /
 * FAQPage payloads stay consistent across all crawlable surfaces.
 */
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import {
  isOgCardPath,
  OG_CARD_HEIGHT,
  OG_CARD_TYPE,
  OG_CARD_WIDTH,
  ogCardUrl,
} from "@/lib/og-cards";

interface BaseHead {
  path: string;
  title: string;
  description: string;
  image?: string | null;
  ogType?: "website" | "article" | "profile" | "event";
}

function basicMeta({ path, title, description, image, ogType = "website" }: BaseHead) {
  const url = `${APP_ORIGIN}${path}`;
  const meta = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:type", content: ogType },
    { property: "og:locale", content: "en_MY" },
    { property: "og:locale:alternate", content: "ms_MY" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:card", content: "summary_large_image" },
  ] as Array<Record<string, string>>;
  if (image) {
    meta.push(
      { property: "og:image", content: image },
      { property: "og:image:secure_url", content: image },
      { property: "og:image:alt", content: title },
      { name: "twitter:image", content: image },
    );
    // Only our own committed cards have a type and size we can state as
    // fact. Declaring dimensions for an arbitrary club/tournament upload
    // would be a guess, and a wrong one makes the preview crop badly.
    if (isOgCardPath(image)) {
      meta.push(
        { property: "og:image:type", content: OG_CARD_TYPE },
        { property: "og:image:width", content: String(OG_CARD_WIDTH) },
        { property: "og:image:height", content: String(OG_CARD_HEIGHT) },
      );
    }
  }
  return { url, meta };
}

function breadcrumbLd(items: { name: string; url: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

function faqLd(faqs: { q: string; a: string }[]) {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

// ---------- City SEO ----------

/**
 * "1 members" shipped in the meta description of every single-member club — and
 * single-member is the common case across the generated hubs, so this is the
 * text Google showed for most of them.
 */
function pluralMembers(n: number): string {
  return `${n} member${n === 1 ? "" : "s"}`;
}

export function buildCitySeoHead(input: {
  sport: string;
  city: string;
  path: string;
  faqs: { q: string; a: string }[];
}) {
  const title = `${input.sport} in ${input.city} — Sessions, Clubs & Hosts | ${APP_BRAND}`;
  const description = `Find ${input.sport.toLowerCase()} sessions, clubs, hosts and tournaments in ${input.city}. Join open games or host your own on ${APP_BRAND} — prayer-aware, no ego.`;
  const sportSlugForUrl = sportSlug(input.sport);
  const citySlugForUrl = input.city.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // Per-sport raster share card. The dynamic `/og/<sport>-<city>` endpoint
  // renders a nicer, city-specific card — but it serves image/svg+xml, which
  // every link-preview crawler drops silently, so hub shares rendered with no
  // image at all. The city is already in og:title; the image only has to be
  // real. See src/lib/og-cards.ts.
  const image = ogCardUrl(APP_ORIGIN, sportSlugForUrl);
  const { url, meta } = basicMeta({ path: input.path, title, description, image });
  // UK city slugs get en-GB hreflang; everything else stays en-MY / ms-MY.
  const UK_CITIES = new Set([
    "london",
    "manchester",
    "birmingham",
    "liverpool",
    "leeds",
    "glasgow",
    "edinburgh",
    "bristol",
    "nottingham",
    "sheffield",
    "cardiff",
    "newcastle",
    "southampton",
    "coventry",
    "leicester",
  ]);
  const isUk = UK_CITIES.has(citySlugForUrl);
  const altLinks: { rel: "alternate"; hrefLang: string; href: string }[] = isUk
    ? [
        { rel: "alternate", hrefLang: "en-GB", href: url },
        { rel: "alternate", hrefLang: "en", href: url },
      ]
    : [
        {
          rel: "alternate",
          hrefLang: "en-MY",
          href: `${APP_ORIGIN}/en-my/${sportSlugForUrl}-${citySlugForUrl}`,
        },
        {
          rel: "alternate",
          hrefLang: "ms-MY",
          href: `${APP_ORIGIN}/ms-my/${sportSlugForUrl}-${citySlugForUrl}`,
        },
      ];
  altLinks.push({ rel: "alternate", hrefLang: "x-default", href: url });
  return {
    meta: [
      ...meta,
      {
        name: "keywords",
        content: `${input.sport.toLowerCase()} ${input.city.toLowerCase()}, ${input.sport.toLowerCase()} near me, ${input.city.toLowerCase()} sports, sports app malaysia, ${input.sport.toLowerCase()} community`,
      },
    ],
    links: [{ rel: "canonical", href: url }, ...altLinks],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebPage",
              name: title,
              url,
              inLanguage: "en-MY",
              isPartOf: { "@type": "WebSite", name: APP_BRAND, url: APP_ORIGIN },
              about: { "@type": "SportsActivityLocation", name: `${input.sport} in ${input.city}` },
            },
            breadcrumbLd([
              { name: "Home", url: APP_ORIGIN },
              { name: input.sport, url: `${APP_ORIGIN}/${sportSlug(input.sport)}-malaysia` },
              { name: input.city, url },
            ]),
            faqLd(input.faqs),
          ],
        }),
      },
    ],
  };
}

// ---------- Club SEO ----------

export function buildClubSeoHead(input: {
  slug: string;
  name: string;
  description: string | null;
  city: string | null;
  sport: string | null;
  logo: string | null;
  banner: string | null;
  memberCount: number;
}) {
  const path = `/club/${input.slug}`;
  const url = `${APP_ORIGIN}${path}`;
  const locale = input.city ? ` in ${input.city}` : "";
  const sportLabel = input.sport ? `${input.sport} ` : "";
  const title = `${input.name} — ${sportLabel}Club${locale} | ${APP_BRAND}`;
  const description =
    input.description?.trim().slice(0, 160) ||
    `${input.name} — a ${input.sport?.toLowerCase() ?? "sports"} club${locale} on ${APP_BRAND}. ${pluralMembers(input.memberCount)}. Founder-led, prayer-aware, no ego.`;
  // A club with no banner or logo used to emit no og:image at all, so its
  // shares rendered bare. Fall back to the sport's card.
  const image = input.banner || input.logo || ogCardUrl(APP_ORIGIN, sportSlug(input.sport ?? ""));

  const { meta } = basicMeta({ path, title, description, image });

  const faqs = [
    {
      q: `How do I join ${input.name}?`,
      a: `Open the club page on ${APP_BRAND}, tap apply. Most chapters are quiet-apply or invitation-only — founders review every request.`,
    },
    {
      q: `Is ${input.name} active?`,
      a: `Yes. ${input.name} has ${input.memberCount} listed member${input.memberCount === 1 ? "" : "s"}${input.city ? ` and runs sessions across ${input.city}` : ""}.`,
    },
    {
      q: `What does it cost?`,
      a: `Joining is free. Session fees are set per game by the host, usually RM10–RM30.`,
    },
  ];

  return {
    meta,
    links: [{ rel: "canonical", href: url }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "SportsClub",
              name: input.name,
              url,
              ...(image ? { image } : {}),
              ...(input.logo ? { logo: input.logo } : {}),
              ...(input.description ? { description: input.description } : {}),
              ...(input.sport ? { sport: input.sport } : {}),
              ...(input.city
                ? {
                    address: {
                      "@type": "PostalAddress",
                      addressLocality: input.city,
                      addressCountry: "MY",
                    },
                  }
                : {}),
            },
            breadcrumbLd([
              { name: "Home", url: APP_ORIGIN },
              { name: "Clubs", url: `${APP_ORIGIN}/clubs` },
              { name: input.name, url },
            ]),
            faqLd(faqs),
          ],
        }),
      },
    ],
  };
}

// ---------- Tournament SEO ----------

export function buildTournamentSeoHead(input: {
  id: string;
  name: string;
  description: string | null;
  city: string | null;
  startsAt: string | null;
  endsAt: string | null;
  banner: string | null;
  feeCents: number;
  clubName: string | null;
}) {
  const path = `/tournament/${input.id}`;
  const url = `${APP_ORIGIN}${path}`;
  const locale = input.city ? ` in ${input.city}` : "";
  const title = `${input.name}${locale} — Tournament | ${APP_BRAND}`;
  const description =
    input.description?.trim().slice(0, 160) ||
    `${input.name}${locale}. Register your team on ${APP_BRAND}. ${input.clubName ? `Hosted by ${input.clubName}. ` : ""}Brackets, standings and live updates.`;
  const image = input.banner || ogCardUrl(APP_ORIGIN, null);
  const { meta } = basicMeta({ path, title, description, image, ogType: "event" });

  const faqs = [
    {
      q: `When is ${input.name}?`,
      a: input.startsAt
        ? `${input.name} starts ${new Date(input.startsAt).toLocaleDateString("en-MY", { dateStyle: "long" })}${input.endsAt ? ` and runs through ${new Date(input.endsAt).toLocaleDateString("en-MY", { dateStyle: "long" })}` : ""}.`
        : "Dates will be published soon — check the tournament page.",
    },
    {
      q: "How do I register?",
      a: `Open the tournament page on ${APP_BRAND} and tap register. Team captains submit roster and pay the entry fee in one flow.`,
    },
    {
      q: "What's the entry fee?",
      a:
        input.feeCents > 0
          ? `${(input.feeCents / 100).toFixed(2)} ${"MYR"} per team.`
          : "Free to enter.",
    },
  ];

  return {
    meta,
    links: [{ rel: "canonical", href: url }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "SportsEvent",
              name: input.name,
              url,
              ...(input.banner ? { image: input.banner } : {}),
              ...(input.description ? { description: input.description } : {}),
              startDate: input.startsAt ?? new Date().toISOString(),
              ...(input.endsAt ? { endDate: input.endsAt } : {}),
              eventStatus: "https://schema.org/EventScheduled",
              eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
              location: {
                "@type": "Place",
                name: input.city || input.clubName || "Malaysia",
                address: {
                  "@type": "PostalAddress",
                  addressLocality: input.city || "Kuala Lumpur",
                  addressCountry: "MY",
                },
              },

              ...(input.clubName
                ? { organizer: { "@type": "SportsOrganization", name: input.clubName } }
                : {}),
              ...(input.feeCents > 0
                ? {
                    offers: {
                      "@type": "Offer",
                      price: (input.feeCents / 100).toFixed(2),
                      priceCurrency: "MYR",
                      url,
                      availability: "https://schema.org/InStock",
                    },
                  }
                : {}),
            },
            breadcrumbLd([
              { name: "Home", url: APP_ORIGIN },
              { name: "Tournaments", url: `${APP_ORIGIN}/tournaments` },
              { name: input.name, url },
            ]),
            faqLd(faqs),
          ],
        }),
      },
    ],
  };
}

function sportSlug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
