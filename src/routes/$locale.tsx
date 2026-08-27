/**
 * Locale layout — validates `/{lang}-{country}` and renders children.
 * Sets the document <html lang dir> client-side so RTL markets read
 * correctly. SSR-rendered shell stays in English (the root layout
 * controls that) — crawlers still get the correct signal via og:locale,
 * hreflang and JSON-LD `inLanguage` set on each leaf route.
 */
import { useEffect } from "react";
import { createFileRoute, notFound, Outlet, redirect } from "@tanstack/react-router";
import { parseLocale, DEFAULT_LOCALE } from "@/lib/locales";

/** `en-my`, `ar-ae` — the shape of a locale segment, known or not. */
const LOCALE_SHAPED = /^[a-z]{2}-[a-z]{2}$/i;

export const Route = createFileRoute("/$locale")({
  beforeLoad: ({ params }) => {
    const locale = parseLocale(params.locale);
    if (locale) return { locale };

    // A locale-SHAPED segment we don't serve (say /de-de) is a real visitor in
    // the wrong market — send them to the default one.
    if (LOCALE_SHAPED.test(params.locale)) {
      throw redirect({ to: "/$locale", params: { locale: DEFAULT_LOCALE.code.toLowerCase() } });
    }

    // Anything else is not a locale at all. This route is one dynamic segment
    // at the root, so it was catching EVERY unknown single-segment path and
    // redirecting it to /en-my — which answers 200 with a real page. That is a
    // soft 404: /totally-made-up-path resolved to "Sports in Malaysia" instead
    // of telling the crawler the URL does not exist, on the domain under
    // AdSense review. Not-found is the honest answer.
    throw notFound();
  },
  component: LocaleLayout,
});

function LocaleLayout() {
  const { locale } = Route.useRouteContext();
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale.code;
    document.documentElement.dir = locale.dir;
    return () => {
      document.documentElement.dir = "ltr";
    };
  }, [locale]);
  return <Outlet />;
}
