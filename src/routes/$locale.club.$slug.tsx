/**
 * Locale-aware public club page — `/{lang}-{country}/club/{slug}`.
 *
 * Same data + component as the canonical /club/$clubId route, with a
 * localized title/description, og:locale, and hreflang alternates to
 * every supported locale. Entity content (club name, banner, members)
 * is language-neutral; the UI chrome / metadata flips per locale.
 */
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { PublicClubPage } from "@/components/seo/PublicClubPage";
import { getPublicClub } from "@/lib/seo-public.functions";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { parseLocale, DEFAULT_LOCALE, ALL_LOCALES, type Locale } from "@/lib/locales";
import { localizedPath } from "@/lib/seo-i18n";

function hreflangLinks(slug: string) {
  const links = ALL_LOCALES.map((l) => ({
    rel: "alternate" as const,
    hreflang: l.code,
    href: `${APP_ORIGIN}${localizedPath.club(l, slug)}`,
  }));
  links.push({
    rel: "alternate",
    hreflang: "x-default",
    href: `${APP_ORIGIN}${localizedPath.club(DEFAULT_LOCALE, slug)}`,
  });
  return links;
}

export const Route = createFileRoute("/$locale/club/$slug")({
  loader: async ({ params }) => {
    const locale = parseLocale(params.locale);
    if (!locale) throw notFound();
    const data = await getPublicClub({ data: { slug: params.slug } });
    if (!data) {
      throw redirect({ to: "/clubs/$clubId", params: { clubId: params.slug } });
    }
    return { ...data, locale };
  },
  head: ({ params, loaderData }) => {
    const locale: Locale = loaderData?.locale ?? parseLocale(params.locale) ?? DEFAULT_LOCALE;
    const club = loaderData?.club;
    // A legacy duplicate row canonicalises to its winning twin instead of
    // competing with it for the same club. See @/lib/club-canonical.
    const canonicalSlug =
      (club as { canonical_slug?: string } | undefined)?.canonical_slug ?? params.slug;
    const url = `${APP_ORIGIN}${localizedPath.club(locale, canonicalSlug)}`;
    const name = club?.name ?? "Club";
    const title = `${name} — ${APP_BRAND}`;
    const description =
      club?.description ?? `${name} on ${APP_BRAND}. Sessions, tournaments and members.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:locale", content: locale.ogLocale },
        { property: "og:type", content: "website" },
        ...(club?.banner_url ? [{ property: "og:image", content: club.banner_url }] : []),
      ],
      links: [{ rel: "canonical", href: url }, ...hreflangLinks(canonicalSlug)],
      scripts: club
        ? [
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "SportsOrganization",
                name: club.name,
                ...(club.description ? { description: club.description } : {}),
                ...(club.logo_url ? { logo: club.logo_url } : {}),
                ...(club.banner_url ? { image: club.banner_url } : {}),
                ...(club.city
                  ? {
                      address: {
                        "@type": "PostalAddress",
                        addressLocality: club.city,
                        addressCountry: locale.country,
                      },
                    }
                  : {}),
                url,
                inLanguage: locale.code,
              }),
            },
          ]
        : undefined,
    };
  },
  component: LocaleClubRoute,
});

function LocaleClubRoute() {
  const { club, sessions, tournaments } = Route.useLoaderData();
  return <PublicClubPage club={club} sessions={sessions} tournaments={tournaments} />;
}
