/**
 * Locale-aware public user profile — `/{lang}-{country}/u/{handle}`.
 *
 * Loads the same identity data as /u/$handle and emits localized head
 * with hreflang alternates pointing at every supported locale. Profiles
 * are language-neutral content; locale prefix is purely for discovery
 * and search-engine country targeting.
 */
import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { resolveUserHandle } from "@/lib/slug.functions";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import {
  parseLocale,
  DEFAULT_LOCALE,
  ALL_LOCALES,
  type Locale,
} from "@/lib/locales";
import { localizedPath } from "@/lib/seo-i18n";

function hreflangLinks(handle: string) {
  const links = ALL_LOCALES.map((l) => ({
    rel: "alternate" as const,
    hreflang: l.code,
    href: `${APP_ORIGIN}${localizedPath.user(l, handle)}`,
  }));
  links.push({
    rel: "alternate",
    hreflang: "x-default",
    href: `${APP_ORIGIN}${localizedPath.user(DEFAULT_LOCALE, handle)}`,
  });
  return links;
}

export const Route = createFileRoute("/$locale/u/$handle")({
  loader: async ({ params }) => {
    const locale = parseLocale(params.locale);
    if (!locale) throw notFound();
    const res = await resolveUserHandle({ data: { handle: params.handle } });
    if (!res.id) {
      // Forward to the canonical handle resolution which renders the
      // cinematic 404 — we don't duplicate that surface per locale.
      throw redirect({ to: "/u/$handle", params: { handle: params.handle } });
    }
    return { handle: res.handle, displayName: res.displayName, userId: res.id, locale };
  },
  head: ({ params, loaderData }) => {
    const locale: Locale = loaderData?.locale ?? parseLocale(params.locale) ?? DEFAULT_LOCALE;
    const name = loaderData?.displayName ?? params.handle;
    const url = `${APP_ORIGIN}${localizedPath.user(locale, params.handle)}`;
    const title = `${name} — ${APP_BRAND}`;
    const description = `${name}'s athlete profile on ${APP_BRAND}: sessions, clubs, achievements.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: url },
        { property: "og:locale", content: locale.ogLocale },
        { property: "og:type", content: "profile" },
      ],
      links: [
        { rel: "canonical", href: url },
        ...hreflangLinks(params.handle),
      ],
      scripts: [{
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Person",
          name,
          url,
          inLanguage: locale.code,
        }),
      }],
    };
  },
  // Lazy-load the heavy profile UI by reusing the canonical route's component path.
  // Keeping a slim component here avoids duplicating the 600+ line implementation.
  component: () => {
    if (typeof window !== "undefined") {
      const { handle, locale } = Route.useParams() as { handle: string; locale: string };
      // Redirect to canonical /u/$handle which already renders the full UI.
      window.location.replace(`/u/${handle}?from=${encodeURIComponent(locale)}`);
    }
    return null;
  },
});
