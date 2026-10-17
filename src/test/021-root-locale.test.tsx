// @vitest-environment node
// Real production root, real router and real request context. No injected locale
// provider, translator mock, source rewriting or framework-hook replacement.
import React from "react";
import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createRoute, createRouter } from "@tanstack/react-router";
import { createRequestHandler, defaultRenderHandler } from "@tanstack/react-router/ssr/server";
import { requestHandler } from "@tanstack/start-server-core/request-response";
import { Route } from "@/routes/__root";
import { useI18n } from "@/lib/i18n";

function RequestHeading() {
  const { t, locale, dir } = useI18n();
  return <main data-request-locale={locale} data-request-dir={dir}><h1>{t("nav.home")}</h1></main>;
}

const leaf = createRoute({ getParentRoute: () => Route, path: "/", component: RequestHeading });
const tree = Route.addChildren([leaf]);

async function renderRequest(headers: HeadersInit) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const serve = requestHandler(async (request) => {
    // Yield inside the real request scope to overlap the mixed-language requests.
    await Promise.resolve();
    return createRequestHandler({ request, createRouter: () => createRouter({
      routeTree: tree,
      context: { queryClient },
      isServer: true,
    }) })(defaultRenderHandler);
  });
  try {
    const response = await serve(new Request("https://ilwir.test/", { headers }), {});
    return { status: response.status, html: await response.text() };
  } finally {
    queryClient.clear();
  }
}

describe("021 T003 actual root request locale (PHD5-003)", () => {
  it.each([
    ["ar", "الرئيسية", "rtl"],
    ["ur", "ہوم", "rtl"],
  ])("server-renders the %s request heading and matching document attributes", async (locale, heading, dir) => {
    const { status, html } = await renderRequest({ cookie: `ilwir_locale=${locale}` });
    expect(status).toBe(200);
    expect(html).toContain(`<h1>${heading}</h1>`);
    expect(html).toMatch(new RegExp(`<html[^>]*lang="${locale}"`));
    expect(html).toMatch(new RegExp(`<html[^>]*dir="${dir}"`));
    expect(html).toContain(`data-request-locale="${locale}"`);
  });

  it("negotiates the same header-only locale for the html element and body", async () => {
    const { html } = await renderRequest({ "accept-language": "ar;q=1, en;q=0.5" });
    expect(html).toContain("<h1>الرئيسية</h1>");
    expect(html).toMatch(/<html[^>]*lang="ar"/);
    expect(html).toMatch(/<html[^>]*dir="rtl"/);
  });

  it("isolates 50 overlapping requests without a caller-created locale store", async () => {
    const cases = Array.from({ length: 50 }, (_, index) => index % 2 === 0
      ? { locale: "ar", heading: "الرئيسية" }
      : { locale: "ur", heading: "ہوم" });
    const results = await Promise.all(cases.map(({ locale }) => renderRequest({ cookie: `ilwir_locale=${locale}` })));
    for (const [index, result] of results.entries()) {
      expect(result.status).toBe(200);
      expect(result.html).toContain(`<h1>${cases[index].heading}</h1>`);
      expect(result.html).toContain(`data-request-locale="${cases[index].locale}"`);
      expect(result.html).toContain('data-request-dir="rtl"');
      expect(result.html).toMatch(new RegExp(`<html[^>]*lang="${cases[index].locale}"`));
      expect(result.html).toMatch(/<html[^>]*dir="rtl"/);
    }
  });
});
