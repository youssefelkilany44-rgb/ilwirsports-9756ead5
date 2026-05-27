/**
 * Aggregated SEO coverage report for ILWIR public pages.
 *
 * GET /api/public/seo-coverage
 *   -> { ok, count, results: [{ path, url, ok, errors, validatedTypes, hasInternalLinks }] }
 *
 * Crawls a curated list of high-value public routes, validates JSON-LD
 * (SportsClub / SportsEvent / Person / BreadcrumbList / FAQPage) and
 * confirms each page ships an InternalLinkGraph block.
 */
import { createFileRoute } from "@tanstack/react-router";
import { validateHtmlJsonLd } from "@/lib/seo-jsonld-validate";

const ORIGIN = "https://ilwirsports.app";

const ROUTES: string[] = [
  "/",
  "/sports-malaysia",
  "/futsal-kuala-lumpur",
  "/badminton-petaling-jaya",
  "/padel-subang",
  "/pickleball-shah-alam",
  "/padel-mont-kiara",
  "/blog",
  "/blog/sports-community-malaysia",
  "/blog/women-sports-malaysia",
  "/blog/sports-near-me-malaysia",
];

async function checkOne(path: string) {
  const url = `${ORIGIN}${path}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "ILWIR-SEO-Coverage/1.0" },
    });
    if (!res.ok) {
      return {
        path,
        url,
        ok: false,
        errors: [{ type: "HTTP", missing: [`status-${res.status}`] }],
        validatedTypes: [],
        hasInternalLinks: false,
      };
    }
    const html = await res.text();
    const jsonLd = validateHtmlJsonLd(html);
    const hasInternalLinks = /Explore the network|InternalLinkGraph/i.test(html);
    return {
      path,
      url,
      ok: jsonLd.ok && hasInternalLinks,
      errors: [
        ...jsonLd.errors,
        ...(hasInternalLinks
          ? []
          : [{ type: "InternalLinks", missing: ["InternalLinkGraph"] }]),
      ],
      validatedTypes: jsonLd.validatedTypes,
      hasInternalLinks,
    };
  } catch (e) {
    return {
      path,
      url,
      ok: false,
      errors: [{ type: "FETCH", missing: ["network"], detail: String(e) }],
      validatedTypes: [],
      hasInternalLinks: false,
    };
  }
}

export const Route = createFileRoute("/api/public/seo-coverage")({
  server: {
    handlers: {
      GET: async () => {
        const results = await Promise.all(ROUTES.map(checkOne));
        const ok = results.every((r) => r.ok);
        const passing = results.filter((r) => r.ok).length;
        return Response.json(
          { ok, count: results.length, passing, results },
          {
            headers: {
              "Cache-Control": "public, max-age=120",
              "Access-Control-Allow-Origin": "*",
            },
          },
        );
      },
    },
  },
});
