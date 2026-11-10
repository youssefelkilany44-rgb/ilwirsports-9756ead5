import { FOUNDER_PROFILE_SLUG, isVerifiedFounderByline } from "@/lib/seo-jsonld";

/** Preserve the owner's explicitly selected verified founder alias on that article.
 * A blank/unknown byline must NEVER silently become the founder. */
export function displayArticleAuthor(byline: string | null | undefined) {
  const name = byline?.trim() || "ILWIR Editorial";
  if (name === "ILWIR Editorial") return { byline: name, title: "Editor, ILWIR Sports" };
  return { byline: name, title: isVerifiedFounderByline(name) ? "Founder, ILWIR Sports" : "Editor, ILWIR Sports" };
}

/** The visible CMS byline must match a real public author identity.
 * A team byline never inherits the founder's personal headshot. */
export function linkedArticleAuthor(byline: string | null | undefined) {
  const { byline: name } = displayArticleAuthor(byline);
  if (name === "ILWIR Editorial") {
    return { name, href: "/authors/ilwir-editorial", avatar: null };
  }
  if (isVerifiedFounderByline(name)) {
    return { name, href: `/authors/${FOUNDER_PROFILE_SLUG}`, avatar: "/authors/yusuf-hatem-avatar.jpg" };
  }
  return { name, href: null, avatar: null };
}
