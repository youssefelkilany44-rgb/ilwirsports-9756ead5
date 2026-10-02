/**
 * Locale-aware public tournament page — `/{lang}-{country}/tournament/{id}`.
 *
 * Mirrors /tournament/$id with localized head + hreflang alternates.
 */
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { PublicTournamentPage } from "@/components/seo/PublicTournamentPage";
import { getPublicTournament } from "@/lib/seo-public.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { parseLocale, DEFAULT_LOCALE, ALL_LOCALES, type Locale } from "@/lib/locales";
import { localizedPath } from "@/lib/seo-i18n";

function hreflangLinks(id: string) {
  const links = ALL_LOCALES.map((l) => ({
    rel: "alternate" as const,
    hrefLang: l.code,
    href: `${APP_ORIGIN}${localizedPath.tournament(l, id)}`,
  }));
  links.push({
    rel: "alternate",
    hrefLang: "x-default",
    href: `${APP_ORIGIN}${localizedPath.tournament(DEFAULT_LOCALE, id)}`,
  });
  return links;
}

export const Route = createFileRoute("/$locale/tournament/$id")({
  loader: async ({ params }) => {
    const locale = parseLocale(params.locale);
    if (!locale) throw notFound();
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw notFound();
    // Timeout → null → the existing redirect to the client-rendered in-app page.
    const data = await withDeadline(
      getPublicTournament({ data: { id: params.id } }),
      SSR_LOADER_DEADLINE_MS,
      null,
      "$locale.tournament.$id public-tournament",
    );
    if (!data) {
      throw redirect({ to: "/tournaments/$tournamentId", params: { tournamentId: params.id } });
    }
    return { ...data, locale };
  },
  head: ({ params, loaderData }) => {
    const locale: Locale = loaderData?.locale ?? parseLocale(params.locale) ?? DEFAULT_LOCALE;
    const t = loaderData?.tournament;
    const url = `${APP_ORIGIN}${localizedPath.tournament(locale, params.id)}`;
    const name = t?.name ?? "Tournament";
    const title = `${name} — ${APP_BRAND}`;
    const description =
      t?.description ?? `${name} — register, fixtures and updates on ${APP_BRAND}.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:locale", content: locale.ogLocale },
        { property: "og:type", content: "website" },
        ...(t?.banner_url ? [{ property: "og:image", content: t.banner_url }] : []),
      ],
      links: [{ rel: "canonical", href: url }, ...hreflangLinks(params.id)],
      scripts: t
        ? [
            {
              type: "application/ld+json",
              children: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "SportsEvent",
                name: t.name,
                ...(t.description ? { description: t.description } : {}),
                ...(t.starts_at ? { startDate: t.starts_at } : {}),
                ...(t.ends_at ? { endDate: t.ends_at } : {}),
                ...(t.city
                  ? {
                      location: {
                        "@type": "Place",
                        name: t.city,
                        address: {
                          "@type": "PostalAddress",
                          addressLocality: t.city,
                          addressCountry: locale.country,
                        },
                      },
                    }
                  : {}),
                ...(t.banner_url ? { image: t.banner_url } : {}),
                url,
                inLanguage: locale.code,
                eventStatus: "https://schema.org/EventScheduled",
                eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
              }),
            },
          ]
        : undefined,
    };
  },
  component: LocaleTournamentRoute,
});

function LocaleTournamentRoute() {
  const { tournament, club } = Route.useLoaderData();
  return <PublicTournamentPage tournament={tournament} club={club} />;
}
