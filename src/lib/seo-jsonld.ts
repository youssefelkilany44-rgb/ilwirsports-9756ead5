/**
 * Shared JSON-LD builders for Phase-3 SEO surfaces.
 *
 * Centralized so every route emits identical, validator-clean schema.org
 * payloads for Article, SportsEvent, BreadcrumbList and SportsOrganization.
 * Validated by src/test/seo-jsonld-*.test.ts on every PR via the SEO CI
 * workflow.
 */
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import type { PublicAuthorProfile } from "./article-author-profile";
import { buildPublicAuthorNode, profileMatchesByline } from "./article-author-public";

export const ORG_NAME = "ILWIR SPORTS";
export const ORG_LEGAL_NAME = "KILANY (M) SDN BHD";
export const ORG_SAME_AS = [
  "https://www.instagram.com/ilwirsports",
  "https://www.facebook.com/ilwirsports",
  "https://tiktok.com/@ilwirsports",
  "https://youtube.com/@ilwirsports",
  "https://x.com/ilwirsports",
  "https://chat.whatsapp.com/IL1j66IBFOi6Sxp8GW3tf3",
] as const;

const ABS = (path: string) =>
  path.startsWith("http") ? path : `${APP_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;

export interface ArticleJsonLdInput {
  url: string; // absolute
  title: string;
  description: string;
  image?: string; // absolute or root-relative
  datePublished: string; // ISO
  dateModified?: string;
  authorName?: string;
  /** undefined preserves verified legacy fallback; null is a known absent profile. */
  authorProfile?: PublicAuthorProfile | null;
}

export function buildArticleJsonLd(i: ArticleJsonLdInput) {
  const image = ABS(i.image ?? "/og-default.jpg?v=3");
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${i.url}#article`,
    headline: i.title,
    description: i.description,
    image: [image],
    datePublished: i.datePublished,
    dateModified: i.dateModified ?? i.datePublished,
    mainEntityOfPage: { "@type": "WebPage", "@id": i.url },
    author: i.authorProfile !== undefined ? (
      i.authorProfile && profileMatchesByline(i.authorProfile, i.authorName)
        ? buildPublicAuthorNode(i.authorProfile)
        : { "@type": i.authorName && i.authorName !== "ILWIR Editorial" ? "Person" : "Organization", name: i.authorName ?? APP_BRAND }
    ) : {
      "@type": i.authorName && i.authorName !== "ILWIR Editorial" ? "Person" : "Organization",
      name: i.authorName ?? APP_BRAND,
      url:
        i.authorName === "ILWIR Editorial" ? `${APP_ORIGIN}/authors/ilwir-editorial` : APP_ORIGIN,
    },
    publisher: {
      "@type": "Organization",
      name: APP_BRAND,
      url: APP_ORIGIN,
      logo: { "@type": "ImageObject", url: `${APP_ORIGIN}/og-default.jpg?v=3` },
    },
  };
}

// ---- E-E-A-T graph nodes (Phase-5 authority) -----------------------------

export const ORG_ID = `${APP_ORIGIN}#organization`;
export const EDITORIAL_ORGANIZATION_ID = `${APP_ORIGIN}/authors/ilwir-editorial#organization`;
export const EDITORIAL_PROFILE_ID = `${APP_ORIGIN}/authors/ilwir-editorial#profile`;

export function buildOrganizationNode() {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: ORG_NAME,
    legalName: ORG_LEGAL_NAME,
    alternateName: ["ILWIR", "ILWIR Sports Malaysia"],
    url: APP_ORIGIN,
    logo: { "@type": "ImageObject", url: `${APP_ORIGIN}/og-default.jpg?v=3` },
    description:
      "Malaysia's faith-first sports community app for real sessions, QR attendance, clubs, competitions, and earned player progress.",
    sameAs: [...ORG_SAME_AS],
  };
}

export function buildEditorialOrganizationNode() {
  const profileUrl = `${APP_ORIGIN}/authors/ilwir-editorial`;
  return {
    "@type": "Organization",
    "@id": EDITORIAL_ORGANIZATION_ID,
    name: "ILWIR Editorial",
    url: profileUrl,
    mainEntityOfPage: { "@id": EDITORIAL_PROFILE_ID },
    parentOrganization: { "@id": ORG_ID },
    knowsAbout: [
      "Sports community building",
      "Futsal",
      "Football",
      "Badminton",
      "Padel",
      "Pickleball",
      "Player development",
    ],
  };
}

/**
 * Founder Person node — Yusuf Hatem (owner-confirmed spelling, 2026-10-24).
 * Linked only from articles whose stored byline matches the real founder.
 * Other contributors must not inherit the founder's verified credentials. Only owner-confirmed facts
 * are published here; sameAs stays out until the owner confirms a public link.
 */
export const FOUNDER_NAME = "Yusuf Hatem";
/** Owner-verified alternate byline, used for lookups and structured identity; canonical profile stays unchanged. */
export const FOUNDER_LEGACY_NAMES = ["Yusuf Kilany"] as const;
/** Byline role shown beside the name. */
export const FOUNDER_TITLE = "Founder, ILWIR Sports";
/** Person.jobTitle. The BEM registration number is never published. */
export const FOUNDER_JOB_TITLE = "Graduate Mechatronics Engineer";
export const FOUNDER_PROFILE_SLUG = "yusuf-hatem";
/** Only these verified editorial bylines may reference the founder Person node. */
export function isVerifiedFounderByline(value: string | null | undefined): boolean {
  const name = value?.trim();
  return name === FOUNDER_NAME || FOUNDER_LEGACY_NAMES.some((alias) => alias === name);
}
export const FOUNDER_EDUCATION = ["De Montfort University", "Asia Pacific University"] as const;
export const FOUNDER_LANGUAGES = ["ar", "en", "ms"] as const;

export function buildFounderPersonNode() {
  return {
    "@type": "Person",
    "@id": `${APP_ORIGIN}/#founder`,
    name: FOUNDER_NAME,
    alternateName: [...FOUNDER_LEGACY_NAMES],
    jobTitle: FOUNDER_JOB_TITLE,
    description:
      "BEM-registered Graduate Engineer (mechatronics), based in Kuala Lumpur, Malaysia. Founder of ILWIR SPORTS.",
    url: `${APP_ORIGIN}/authors/${FOUNDER_PROFILE_SLUG}`,
    image: `${APP_ORIGIN}/authors/yusuf-hatem-avatar.jpg`,
    worksFor: { "@id": ORG_ID },
    alumniOf: FOUNDER_EDUCATION.map((name) => ({ "@type": "CollegeOrUniversity", name })),
    knowsLanguage: [...FOUNDER_LANGUAGES],
    knowsAbout: [
      "Sports community building",
      "Futsal",
      "Football",
      "Padel",
      "Pickleball",
      "Badminton",
      "Grassroots sports development",
      "Malaysia sports scene",
    ],
  };
}

export interface FaqItem {
  question: string;
  answer: string;
}

export function buildFaqJsonLd(items: FaqItem[], pageUrl: string) {
  return {
    "@type": "FAQPage",
    "@id": `${pageUrl}#faq`,
    mainEntity: items.map((q) => ({
      "@type": "Question",
      name: q.question,
      acceptedAnswer: { "@type": "Answer", text: q.answer },
    })),
  };
}

/**
 * Connected @graph for an article page — Article ↔ Person/Author ↔
 * Organization ↔ BreadcrumbList (+ FAQPage when present). Lets crawlers
 * traverse Author → Sport → Country → City → Club → Session from a
 * single article without orphan pages.
 */
export function buildArticleGraph(input: {
  article: ArticleJsonLdInput;
  breadcrumbs: BreadcrumbItem[];
  faq?: FaqItem[];
}) {
  const article = buildArticleJsonLd(input.article) as any;
  const isEditorial = input.article.authorName === "ILWIR Editorial";
  if (isEditorial) article.author = { "@id": EDITORIAL_ORGANIZATION_ID };
  article.publisher = { "@id": ORG_ID };
  delete article["@context"];

  const breadcrumb: any = buildBreadcrumbJsonLd(input.breadcrumbs);
  breadcrumb["@id"] = `${input.article.url}#breadcrumb`;

  const graph: unknown[] = [article, buildOrganizationNode(), breadcrumb];
  const profile = input.article.authorProfile;
  if (profile && profileMatchesByline(profile, input.article.authorName)) {
    const node = buildPublicAuthorNode(profile);
    article.author = { "@id": node["@id"] };
    graph.push(node);
  } else if (profile === undefined && isEditorial) {
    graph.push(buildEditorialOrganizationNode());
  } else if (profile === undefined && isVerifiedFounderByline(input.article.authorName)) {
    article.author = { "@id": APP_ORIGIN + "/#founder" };
    graph.push(buildFounderPersonNode());
  } else {
    const name = input.article.authorName?.trim();
    article.author = name
      ? { "@type": isEditorial ? "Organization" : "Person", name }
      : { "@id": ORG_ID };
  }
  if (input.faq?.length) graph.push(buildFaqJsonLd(input.faq, input.article.url));
  return { "@context": "https://schema.org", "@graph": graph };
}

export interface SportsEventJsonLdInput {
  url: string;
  name: string;
  sport: string;
  startDate: string;
  endDate?: string;
  city?: string;
  country?: string;
  venueName?: string;
  status?: "scheduled" | "cancelled" | "postponed";
}

export function buildSportsEventJsonLd(i: SportsEventJsonLdInput) {
  const statusMap = {
    scheduled: "https://schema.org/EventScheduled",
    cancelled: "https://schema.org/EventCancelled",
    postponed: "https://schema.org/EventPostponed",
  } as const;
  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    "@id": `${i.url}#event`,
    name: i.name,
    sport: i.sport,
    startDate: i.startDate,
    endDate: i.endDate ?? i.startDate,
    eventStatus: statusMap[i.status ?? "scheduled"],
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: i.venueName ?? i.city ?? "Venue",
      address: {
        "@type": "PostalAddress",
        addressLocality: i.city ?? undefined,
        addressCountry: i.country ?? undefined,
      },
    },
    organizer: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
    url: i.url,
  };
}

export interface BreadcrumbItem {
  name: string;
  url: string; // absolute
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

export interface SportsOrganizationJsonLdInput {
  url: string;
  name: string;
  sport: string;
  city?: string;
  country?: string;
}

export function buildSportsOrganizationJsonLd(i: SportsOrganizationJsonLdInput) {
  return {
    "@context": "https://schema.org",
    "@type": "SportsOrganization",
    name: i.name,
    sport: i.sport,
    url: i.url,
    address: {
      "@type": "PostalAddress",
      addressLocality: i.city ?? undefined,
      addressCountry: i.country ?? undefined,
    },
  };
}

export function jsonLdScript(payload: unknown) {
  return { type: "application/ld+json", children: JSON.stringify(payload) };
}
