/**
 * Spec 019 FR-019-08 / T207 — dynamic /llms.txt.
 *
 * Replaces the static public/llms.txt (deleted in this change: a file in public/
 * shadows this route). The curated editorial copy is served verbatim from
 * src/lib/llms-static.ts; the catalogue sections below it are generated from the
 * live published rows, so the file can never advertise a product or article that
 * is not actually published.
 *
 * Follows the repo's text-route convention (see src/routes/sitemap-products[.]xml.ts).
 */
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { LLMS_CURATED } from "@/lib/llms-static";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";
import { fillProductSeo } from "@/lib/store/product-seo";

const CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

function oneLine(product: Record<string, unknown>): string {
  const description =
    typeof product.description === "string" ? product.description.trim() : "";
  if (description) return description.replace(/\s+/g, " ");
  const fill = fillProductSeo(product as never);
  const generated = fill.metadata.seo_description;
  return typeof generated === "string" ? generated : "";
}

function text(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: async () => {
        // Server-only modules load inside the handler so no client chunk can
        // ever reach them (push-gate R2).
        const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
        const { reportServerError, toReport } = await import("@/lib/error-reporter.server");
        try {
          const client = getPublicStoreClient();
          const { listSportHubCoverage } = await import("@/lib/sports-hub.functions");
          const { getSport } = await import("@/lib/seo-taxonomy");
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

          const { data: products, error: pErr } = await client
            .from("store_public_products")
            .select("slug, title, description, product_kind, billing_model, price_cents, currency, external_url, metadata")
            .not("slug", "is", null)
            .order("sort", { ascending: true })
            .limit(2000);
          if (pErr) throw pErr;
          // 021 FR-007 — AI crawlers are never directed to QA fixtures.
          const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue.server");
          const eligibleProducts = (products ?? []).filter(isPublicCatalogueEligible);

          const { data: articles, error: aErr } = await client
            .from("articles")
            .select("slug, title, excerpt, meta_description")
            .eq("status", "published")
            .or(excludesNonIndexableSessionArticles)
            .not("slug", "is", null)
            .order("published_at", { ascending: false })
            .limit(2000);
          if (aErr) throw aErr;

          const sessionAfter = new Date().toISOString();
          const { data: sessions, error: sErr } = await supabaseAdmin
            .from("sessions")
            .select("slug, title, start_at")
            .eq("visibility", "public")
            .not("slug", "is", null)
            .gt("start_at", sessionAfter)
            .order("start_at", { ascending: true })
            .limit(5000);
          if (sErr) throw sErr;

          const seenHubPaths = new Set<string>();
          const hubLines = (await listSportHubCoverage()).flatMap((coverage) => {
            const sport = getSport(coverage.sport);
            if (!sport) return [];
            // Keep this inventory aligned with sitemap-sports.xml: only the
            // same content-backed, canonical sport and sport-city paths.
            const path = coverage.city
              ? `/sports/${sport.slug}/${coverage.city}`
              : `/sports/${sport.slug}`;
            if (seenHubPaths.has(path)) return [];
            seenHubPaths.add(path);
            const label = coverage.city
              ? `${sport.name} in ${coverage.cityName ?? coverage.city}`
              : sport.name;
            return [`- [${label}](${path})`];
          });

          const sessionLines = (sessions ?? []).flatMap((session) => {
            if (!session.slug) return [];
            const title = typeof session.title === "string" ? session.title : String(session.slug);
            const startAt = typeof session.start_at === "string" ? Date.parse(session.start_at) : Number.NaN;
            // Keep /llms.txt aligned with /session/$slug's public + future +
            // non-QA indexing rule, including a local future check and the
            // route's exact QA/test title prefixes.
            if (
              !Number.isFinite(startAt) ||
              startAt <= Date.now() ||
              /^\s*(\[qa\]|qa[-_ ]|test[-_ ])/i.test(title)
            ) {
              return [];
            }
            return [
              `- [${title.replace(/\s+/g, " ").trim()}](/session/${encodeURIComponent(session.slug)})`,
            ];
          });

          const productLines = eligibleProducts.flatMap((p) => {
            const row = p as unknown as Record<string, unknown>;
            if (!row.slug) return [];
            const answer = oneLine(row);
            const title = typeof row.title === "string" ? row.title : String(row.slug);
            return [`- [${title}](/product/${encodeURIComponent(String(row.slug))})${answer ? `: ${answer}` : ""}`];
          });

          const articleLines = (articles ?? []).flatMap((a) => {
            const row = a as unknown as Record<string, unknown>;
            if (!row.slug) return [];
            const summary =
              (typeof row.excerpt === "string" && row.excerpt.trim()) ||
              (typeof row.meta_description === "string" && row.meta_description.trim()) ||
              "";
            const title = typeof row.title === "string" ? row.title : String(row.slug);
            return [`- [${title}](/blog/${encodeURIComponent(String(row.slug))})${summary ? `: ${summary.replace(/\s+/g, " ")}` : ""}`];
          });

          const sections = [
            LLMS_CURATED.trimEnd(),
            "",
            "## Published products",
            "",
            productLines.length ? productLines.join("\n") : "- (none published yet)",
            "",
            "## Published articles",
            "",
            articleLines.length ? articleLines.join("\n") : "- (none published yet)",
            "",
            "## Public sport hubs",
            "",
            hubLines.length ? hubLines.join("\n") : "- (none currently indexable)",
            "",
            "## Indexable public sessions",
            "",
            sessionLines.length ? sessionLines.join("\n") : "- (none currently indexable)",
            "",
          ];

          return text(sections.join("\n"));
        } catch (error) {
          await reportServerError({
            source: "llms.txt",
            route: "/llms.txt",
            ...toReport(error),
          });
          // Fail closed: never serve a stale or partial catalogue as if current.
          return text(`${LLMS_CURATED.trimEnd()}\n`, 200);
        }
      },
    },
  },
});
