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
import { getPublicClub, isSubstantialClub } from "@/lib/seo-public.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { clubSummaryParagraph } from "@/lib/club-summary";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { parseLocale, DEFAULT_LOCALE, type Locale } from "@/lib/locales";
import { localizedPath, buildHreflangAlternates } from "@/lib/seo-i18n";
import { aliasedClubSlug } from "@/lib/club-slug-aliases";

export const Route = createFileRoute("/$locale/club/$slug")({
  loader: async ({ params }) => {
    const locale = parseLocale(params.locale);
    if (!locale) throw notFound();
    // A renamed club keeps its old address working.
    const alias = aliasedClubSlug(params.slug);
    if (alias) {
      throw redirect({
        to: "/$locale/club/$slug",
        params: { locale: params.locale, slug: alias },
        replace: true,
      });
    }
    // Timeout → null → the existing redirect to the client-rendered in-app page.
    const data = await withDeadline(
      getPublicClub({ data: { slug: params.slug } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "$locale.club.$slug public-club",
    );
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
    // Every hub without a description used to ship the SAME meta description
    // with only the name swapped -- 113 near-duplicate snippets on the surface
    // that exists to be indexed. The generated summary states real, differing
    // facts (sport, place, size, what is on), so each page describes itself.
    const summary = club
      ? clubSummaryParagraph({
          name: club.name,
          sport: (club as any).sport ?? null,
          city: club.city ?? null,
          region: (club as any).region ?? null,
          member_count: (club as any).member_count ?? null,
          is_recruiting: (club as any).is_recruiting ?? null,
          sessionCount: loaderData?.sessions?.length ?? 0,
          tournamentCount: loaderData?.tournaments?.length ?? 0,
        })
      : "";
    const substantial = isSubstantialClub({
      member_count: (club as any)?.member_count,
      description: club?.description,
      listing_kind: club?.listing_kind,
      verified: club?.verified,
      sessionsCount: loaderData?.sessions?.length ?? 0,
      tournamentsCount: loaderData?.tournaments?.length ?? 0,
    });
    const description =
      (club?.description ?? "").trim() ||
      summary ||
      `${name} on ${APP_BRAND}. Sessions, tournaments and members.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: substantial ? "index,follow" : "noindex,follow" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:locale", content: locale.ogLocale },
        { property: "og:type", content: "website" },
        ...(club?.banner_url ? [{ property: "og:image", content: club.banner_url }] : []),
      ],
      links: [
        { rel: "canonical", href: url },
        ...buildHreflangAlternates(`/club/${canonicalSlug}`),
      ],
      scripts: club
        ? [
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "SportsOrganization",
                name: club.name,
                ...((club.description ?? "").trim() || summary
                  ? { description: (club.description ?? "").trim() || summary }
                  : {}),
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
