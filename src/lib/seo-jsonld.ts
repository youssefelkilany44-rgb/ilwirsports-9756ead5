/**
 * Shared JSON-LD builders for Phase-3 SEO surfaces.
 *
 * Centralized so every route emits identical, validator-clean schema.org
 * payloads for Article, SportsEvent, BreadcrumbList and SportsOrganization.
 * Validated by src/test/seo-jsonld-*.test.ts on every PR via the SEO CI
 * workflow.
 */
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

const ABS = (path: string) =>
  path.startsWith("http") ? path : `${APP_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;

export interface ArticleJsonLdInput {
  url: string;            // absolute
  title: string;
  description: string;
  image?: string;         // absolute or root-relative
  datePublished: string;  // ISO
  dateModified?: string;
  authorName?: string;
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
    author: {
      "@type": i.authorName ? "Person" : "Organization",
      name: i.authorName ?? APP_BRAND,
      url: i.authorName === "ILWIR Editorial"
        ? `${APP_ORIGIN}/authors/ilwir-editorial`
        : APP_ORIGIN,
    },
    publisher: {
      "@type": "Organization",
      name: APP_BRAND,
      url: APP_ORIGIN,
      logo: { "@type": "ImageObject", url: `${APP_ORIGIN}/og-default.jpg?v=3` },
    },
  };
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
