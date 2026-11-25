import type { PublicAuthorProfile } from "./article-author-profile";
import { APP_ORIGIN } from "./routes";

export type PublicAuthorResolution =
  | { status: "published"; profile: PublicAuthorProfile }
  | { status: "absent" | "unavailable"; profile: null };

export function profileMatchesByline(
  profile: PublicAuthorProfile,
  byline: string | null | undefined,
): boolean {
  return profile.aliases.includes(byline?.trim() || "ILWIR Editorial");
}

/** Only approved profile facts belong in public structured data. An independent
 * contributor does not acquire a job, affiliation or credential from the site. */
export function buildPublicAuthorNode(profile: PublicAuthorProfile): Record<string, unknown> {
  const url = APP_ORIGIN + "/authors/" + profile.slug;
  const person = profile.kind === "person";
  const id =
    profile.slug === "yusuf-hatem"
      ? APP_ORIGIN + "/#founder"
      : url + (person ? "#person" : "#organization");
  return {
    "@type": person ? "Person" : "Organization",
    "@id": id,
    name: profile.name,
    alternateName: profile.aliases.filter((name) => name !== profile.name),
    url,
    mainEntityOfPage: { "@id": url + "#profile" },
    ...(profile.bio ? { description: profile.bio } : {}),
    ...(profile.portraitUrl
      ? {
          image: profile.portraitUrl.startsWith("/")
            ? APP_ORIGIN + profile.portraitUrl
            : profile.portraitUrl,
        }
      : {}),
    ...(person && profile.role ? { jobTitle: profile.role } : {}),
    ...(person && profile.education.length
      ? { alumniOf: profile.education.map((name) => ({ "@type": "CollegeOrUniversity", name })) }
      : {}),
    ...(person && profile.languages.length ? { knowsLanguage: [...profile.languages] } : {}),
    ...(profile.expertise.length || profile.sports.length
      ? { knowsAbout: [...new Set([...profile.expertise, ...profile.sports])] }
      : {}),
    ...(profile.slug === "yusuf-hatem"
      ? { worksFor: { "@id": APP_ORIGIN + "#organization" } }
      : {}),
    ...(profile.slug === "ilwir-editorial"
      ? { parentOrganization: { "@id": APP_ORIGIN + "#organization" } }
      : {}),
  };
}
