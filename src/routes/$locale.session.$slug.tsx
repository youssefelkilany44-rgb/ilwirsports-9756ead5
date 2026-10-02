/**
 * Locale-aware public session page — `/{lang}-{country}/session/{slug}`.
 *
 * Re-uses PublicSessionPreview with localized head + hreflang. Logged-in
 * users still jump to the canonical /sessions/$sessionId surface so the
 * locale prefix is purely a discovery / SEO concern.
 */
import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Compass } from "lucide-react";
import { previewSessionBySlug } from "@/lib/slug.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { APP_BRAND, APP_ORIGIN } from "@/lib/routes";
import { useAuth } from "@/lib/auth";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";
import { RelatedContent } from "@/components/seo/RelatedContent";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { track } from "@/lib/analytics";
import { parseLocale, DEFAULT_LOCALE, ALL_LOCALES, type Locale } from "@/lib/locales";
import { localizedPath } from "@/lib/seo-i18n";

function hreflangLinks(slug: string) {
  const links = ALL_LOCALES.map((l) => ({
    rel: "alternate" as const,
    hrefLang: l.code,
    href: `${APP_ORIGIN}${localizedPath.session(l, slug)}`,
  }));
  links.push({
    rel: "alternate",
    hrefLang: "x-default",
    href: `${APP_ORIGIN}${localizedPath.session(DEFAULT_LOCALE, slug)}`,
  });
  return links;
}

export const Route = createFileRoute("/$locale/session/$slug")({
  loader: async ({ params }) => {
    const locale = parseLocale(params.locale) ?? DEFAULT_LOCALE;
    try {
      // Timeout → preview null (generic head); the component's own query refetches.
      const res = await withDeadline(
        previewSessionBySlug({ data: { slug: params.slug } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "$locale.session.$slug preview",
      );
      if (!res?.found) return { preview: null, locale };
      return {
        preview: {
          title: res.title,
          startAt: res.startAt,
          endAt: res.endAt,
          venueName: res.venueName,
          description: res.description,
          sportName: res.sportName,
          hostName: res.hostName,
        },
        locale,
      };
    } catch {
      return { preview: null, locale };
    }
  },
  head: ({ params, loaderData }) => {
    const locale: Locale = loaderData?.locale ?? parseLocale(params.locale) ?? DEFAULT_LOCALE;
    const canonical = `${APP_ORIGIN}${localizedPath.session(locale, params.slug)}`;
    const ogImage = `${APP_ORIGIN}/og-default.jpg?v=3`;
    const p = loaderData?.preview ?? null;
    const fmtDate = (iso?: string) => {
      if (!iso) return "";
      try {
        return new Date(iso).toLocaleDateString(locale.code, { day: "numeric", month: "short" });
      } catch {
        return "";
      }
    };
    const titleCore = p
      ? [p.sportName, p.venueName, fmtDate(p.startAt)].filter(Boolean).join(" · ")
      : "Session";
    const title = `${titleCore} — ${APP_BRAND}`.slice(0, 60);
    const description = p?.description?.slice(0, 155) ?? `Join this ${APP_BRAND} session.`;
    const scripts = p
      ? [
          {
            type: "application/ld+json",
            children: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SportsEvent",
              name: p.title,
              ...(p.sportName ? { sport: p.sportName } : {}),
              startDate: p.startAt,
              ...(p.endAt ? { endDate: p.endAt } : {}),
              ...(p.description ? { description: p.description } : {}),
              ...(p.venueName ? { location: { "@type": "Place", name: p.venueName } } : {}),
              ...(p.hostName ? { organizer: { "@type": "Person", name: p.hostName } } : {}),
              eventStatus: "https://schema.org/EventScheduled",
              eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
              url: canonical,
              image: ogImage,
              inLanguage: locale.code,
            }),
          },
        ]
      : undefined;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: titleCore },
        { property: "og:description", content: description },
        { property: "og:url", content: canonical },
        { property: "og:locale", content: locale.ogLocale },
        { property: "og:type", content: "website" },
        { property: "og:image", content: ogImage },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: titleCore },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: canonical }, ...hreflangLinks(params.slug)],
      ...(scripts ? { scripts } : {}),
    };
  },
  component: LocaleSessionRoute,
});

function LocaleSessionRoute() {
  const { slug, locale: localeParam } = Route.useParams();
  const { user, loading: authLoading } = useAuth();
  const preview = useServerFn(previewSessionBySlug);

  useEffect(() => {
    track("deeplink.entry", { surface: "locale-session-slug", slug, locale: localeParam });
  }, [slug, localeParam]);

  const q = useQuery({
    queryKey: ["locale-session-preview", localeParam, slug],
    queryFn: () => preview({ data: { slug } }),
    staleTime: 60_000,
    retry: 1,
  });

  if (!authLoading && user && q.data?.found && q.data.id) {
    return <Navigate to="/sessions/$sessionId" params={{ sessionId: q.data.id }} />;
  }
  if (!authLoading && !user && q.data?.found) {
    stashDeepLink({ kind: "session", slug, href: `/${localeParam}/session/${slug}` });
  }
  if (!q.isLoading && q.data && !q.data.found) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            {APP_BRAND}
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
            This session no longer exists
          </h1>
          <Link
            to="/sessions/map"
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
          >
            <Compass className="h-4 w-4" /> Discover sessions
          </Link>
        </div>
      </div>
    );
  }
  return (
    <>
      <PublicSessionPreview
        data={q.data?.found ? q.data : null}
        loading={q.isLoading || authLoading}
        redirectPath={`/${localeParam}/session/${slug}`}
        kind="session"
      />
      {q.data?.found && q.data.id && (
        <div className="mx-auto max-w-3xl px-4 pb-16">
          <RelatedContent type="session" id={q.data.id} />
        </div>
      )}
    </>
  );
}
