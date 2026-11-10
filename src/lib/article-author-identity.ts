import { FOUNDER_PROFILE_SLUG, isVerifiedFounderByline } from "@/lib/seo-jsonld";

/** The visible CMS byline must match a real public author identity.
 * A team byline never inherits the founder's personal headshot. */
export function linkedArticleAuthor(byline: string | null | undefined) {
  const name = byline?.trim() || "ILWIR Editorial";
  if (name === "ILWIR Editorial") {
    return { name, href: "/authors/ilwir-editorial", avatar: null };
  }
  if (isVerifiedFounderByline(name)) {
    return { name, href: `/authors/${FOUNDER_PROFILE_SLUG}`, avatar: "/authors/yusuf-hatem-avatar.jpg" };
  }
  return { name, href: null, avatar: null };
}
