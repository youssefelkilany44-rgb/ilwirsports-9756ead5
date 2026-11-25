import { FOUNDER_NAME, FOUNDER_PROFILE_SLUG, isVerifiedFounderByline } from "@/lib/seo-jsonld";
import { profileMatchesByline, type PublicAuthorResolution } from "./article-author-public";

/** Preserve the owner's explicitly selected verified founder alias on that article.
 * A blank/unknown byline must NEVER silently become the founder. */
export function displayArticleAuthor(byline: string | null | undefined) {
  const name = byline?.trim() || "ILWIR Editorial";
  if (name === "ILWIR Editorial") return { byline: name, title: "ILWIR Editorial team" };
  return { byline: name, title: isVerifiedFounderByline(name) ? "Founder, ILWIR Sports" : "Contributor" };
}

/** The visible CMS byline must match a real public author identity.
 * A team byline never inherits the founder's personal headshot. */
export function linkedArticleAuthor(byline: string | null | undefined, resolution?: PublicAuthorResolution) {
  const { byline: name } = displayArticleAuthor(byline);
  if (resolution?.status === "published") {
    const profile = resolution.profile;
    return profileMatchesByline(profile, name)
      ? { name, href: "/authors/" + profile.slug, avatar: profile.portraitUrl }
      : { name, href: null, avatar: null };
  }
  if (resolution?.status === "absent") return { name, href: null, avatar: null };
  if (name === "ILWIR Editorial") {
    return { name, href: "/authors/ilwir-editorial", avatar: null };
  }
  if (isVerifiedFounderByline(name)) {
    return { name, href: `/authors/${FOUNDER_PROFILE_SLUG}`, avatar: "/authors/yusuf-hatem-avatar.jpg" };
  }
  return { name, href: null, avatar: null };
}


// Owner-selected default for new staff-authored CMS articles only. A missing
// historical byline, explicit editorial choice, or external author stays intact.
export function newArticleAuthor(value:string|null|undefined):string{
 return value===undefined?FOUNDER_NAME:value?.trim()||"ILWIR Editorial";
}
export function editorialDisclosure(metadata:Record<string,unknown>):boolean{
 return metadata.auto===true||metadata.ai_assisted===true;
}
