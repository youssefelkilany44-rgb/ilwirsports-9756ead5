/**
 * Locale layout — validates `/{lang}-{country}` and renders children.
 * Sets the document <html lang dir> client-side so RTL markets read
 * correctly. SSR-rendered shell stays in English (the root layout
 * controls that) — crawlers still get the correct signal via og:locale,
 * hreflang and JSON-LD `inLanguage` set on each leaf route.
 */
import { useEffect } from "react";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { parseLocale, DEFAULT_LOCALE } from "@/lib/locales";

export const Route = createFileRoute("/$locale")({
  beforeLoad: ({ params }) => {
    const locale = parseLocale(params.locale);
    if (!locale) {
      throw redirect({ to: "/$locale", params: { locale: DEFAULT_LOCALE.code.toLowerCase() } });
    }
    return { locale };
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
