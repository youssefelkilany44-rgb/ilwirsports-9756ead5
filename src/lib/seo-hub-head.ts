/**
 * Spec 016 FR-016-30/31 — shared head for the public tab hubs.
 *
 * Every hub gets: title, description, canonical, og:* (incl. image + locale),
 * twitter:* (so the root's generic twitter copy never leaks onto the hub),
 * a BreadcrumbList and, when given, an FAQPage graph (AEO). The FAQ text here
 * must describe what the product actually does — never invented claims.
 */
import { buildBreadcrumbJsonLd, buildFaqJsonLd, jsonLdScript, type FaqItem } from "@/lib/seo-jsonld";
import type { SocialImage } from "@/lib/public-branding";

const ORIGIN = "https://ilwirsports.app";
const OG_IMAGE = `${ORIGIN}/og-default.jpg?v=3`;

export interface HubHeadInput {
  path: `/${string}`;
  name: string;
  title: string;
  description: string;
  ogDescription?: string;
  faq?: FaqItem[];
  /** Published site-wide social image. Defaults to the static file when absent. */
  ogImage?: SocialImage;
}

export function buildHubHead(input: HubHeadInput) {
  const url = `${ORIGIN}${input.path}`;
  const og = input.ogDescription ?? input.description;
  const image = input.ogImage;
  const imageUrl = image?.url ?? OG_IMAGE;
  const imageType = image?.type ?? "image/jpeg";
  const imageWidth = String(image?.width ?? 1200);
  const imageHeight = String(image?.height ?? 630);
  const scripts = [
    jsonLdScript(
      buildBreadcrumbJsonLd([
        { name: "ILWIR SPORTS", url: `${ORIGIN}/` },
        { name: input.name, url },
      ]),
    ),
  ];
  if (input.faq?.length) {
    scripts.push(jsonLdScript({ "@context": "https://schema.org", ...buildFaqJsonLd(input.faq, url) }));
  }
  return {
    meta: [
      { title: input.title },
      { name: "description", content: input.description },
      { property: "og:title", content: input.title },
      { property: "og:description", content: og },
      { property: "og:url", content: url },
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "en_MY" },
      { property: "og:image", content: imageUrl },
      { property: "og:image:secure_url", content: imageUrl },
      { property: "og:image:type", content: imageType },
      { property: "og:image:width", content: imageWidth },
      { property: "og:image:height", content: imageHeight },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: input.title },
      { name: "twitter:description", content: og },
      { name: "twitter:image", content: imageUrl },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts,
  };
}

export const SESSIONS_FAQ: FaqItem[] = [
  {
    question: "How do I join a sports session on ILWIR?",
    answer:
      "Open a session, check the time, venue and fee, then tap Join. Some sessions need a phone number on your profile or are limited to a category; the session page tells you before you join.",
  },
  {
    question: "Can I host my own game?",
    answer:
      "Yes. Any member can create a session with a time, venue, capacity and fee, share the invite link, and manage the roster, chat and check-in from the host screen.",
  },
  {
    question: "How is attendance confirmed?",
    answer:
      "Players check in at the venue with the session's rotating QR code. A host on their own cannot mark attendance; it comes from real check-ins.",
  },
];

export const CLUBS_FAQ: FaqItem[] = [
  {
    question: "What is an ILWIR club?",
    answer:
      "A club is a sports community on ILWIR with its own members, sessions, chat and announcements, built around Iman, Leadership, Workrate, Ikhlas and Respect.",
  },
  {
    question: "How do I join a club?",
    answer:
      "Open the club's page and request to join or accept an invite from a member. Some clubs approve each member before they can see members-only sessions.",
  },
  {
    question: "Can I start my own club?",
    answer:
      "Yes. Signed-in members can create a club, invite players, and post sessions and announcements for the club.",
  },
];
