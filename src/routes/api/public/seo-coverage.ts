/**
 * Aggregated SEO coverage report for ILWIR public pages.
 *
 * GET /api/public/seo-coverage
 *   -> { ok, count, passing, results: [{ kind, path, url, ok, errors,
 *        validatedTypes, hasInternalLinks }] }
 *
 * Crawls a curated list of high-value static routes AND a sampling of
 * dynamic detail routes (clubs, tournaments, sessions, athletes)
 * discovered from the database. Validates JSON-LD (SportsClub /
 * SportsEvent / Person / BreadcrumbList / FAQPage) and confirms each
 * page ships an InternalLinkGraph block.
 */
import { createFileRoute } from "@tanstack/react-router";
import { validateHtmlJsonLd } from "@/lib/seo-jsonld-validate";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const ORIGIN = "https://ilwirsports.app";

type Kind = "static" | "city" | "club" | "tournament" | "session" | "athlete";

const STATIC_ROUTES: { kind: Kind; path: string }[] = [
  { kind: "static", path: "/" },
  { kind: "static", path: "/sports-malaysia" },
  { kind: "static", path: "/blog" },
  { kind: "static", path: "/blog/sports-community-malaysia" },
  { kind: "static", path: "/blog/women-sports-malaysia" },
  { kind: "static", path: "/blog/sports-near-me-malaysia" },
  { kind: "city", path: "/futsal-kuala-lumpur" },
  { kind: "city", path: "/badminton-petaling-jaya" },
  { kind: "city", path: "/padel-subang" },
  // The two former city targets were actual HTTP 404s on 2026-11-10.
  // Audit established canonical 200 national guides instead of scoring dead URLs.
  { kind: "static", path: "/pickleball-malaysia" },
  { kind: "static", path: "/padel-malaysia" },
];

const PER_KIND_LIMIT = 5;

async function discoverDynamic(): Promise<{ kind: Kind; path: string }[]> {
  const out: { kind: Kind; path: string }[] = [];
  try {
    const [clubs, tournaments, sessions, profiles] = await Promise.all([
      supabaseAdmin
        .from("clubs")
        .select("slug")
        .eq("is_public", true)
        .not("slug", "is", null)
        .limit(PER_KIND_LIMIT),
      supabaseAdmin.from("tournaments").select("id").eq("is_public", true).limit(PER_KIND_LIMIT),
      supabaseAdmin
        .from("sessions")
        .select("slug")
        .eq("visibility", "public")
        .not("slug", "is", null)
        .order("start_at", { ascending: false })
        .limit(PER_KIND_LIMIT),
      supabaseAdmin
        .from("profiles")
        .select("username")
        .eq("is_public", true)
        .not("username", "is", null)
        .limit(PER_KIND_LIMIT),
    ]);
    (clubs.data ?? []).forEach((r) => out.push({ kind: "club", path: `/club/${r.slug}` }));
    (tournaments.data ?? []).forEach((r) =>
      out.push({ kind: "tournament", path: `/tournament/${r.id}` }),
    );
    (sessions.data ?? []).forEach((r) => out.push({ kind: "session", path: `/session/${r.slug}` }));
    (profiles.data ?? []).forEach((r) => out.push({ kind: "athlete", path: `/u/${r.username}` }));
  } catch {
    /* swallow — discovery is best-effort */
  }
  return out;
}

async function checkOne(entry: { kind: Kind; path: string }) {
  const url = `${ORIGIN}${entry.path}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "ILWIR-SEO-Coverage/1.0" },
    });
    if (!res.ok) {
      return {
        ...entry,
        url,
        ok: false,
        errors: [{ type: "HTTP", missing: [`status-${res.status}`] }],
        validatedTypes: [],
        hasInternalLinks: false,
      };
    }
    const html = await res.text();
    const jsonLd = validateHtmlJsonLd(html);
    const hasInternalLinks = /Explore the network|Connected on ILWIR/i.test(html);
    return {
      ...entry,
      url,
      ok: jsonLd.ok && hasInternalLinks,
      errors: [
        ...jsonLd.errors,
        ...(hasInternalLinks ? [] : [{ type: "InternalLinks", missing: ["InternalLinkGraph"] }]),
      ],
      validatedTypes: jsonLd.validatedTypes,
      hasInternalLinks,
    };
  } catch (e) {
    return {
      ...entry,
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
      GET: async ({ request }) => {
        const url = new URL(request.url);
        // ?only=/blog,/sports-malaysia,/tournament/*,/u/*
        const onlyParam = url.searchParams.get("only");
        const allow = onlyParam
          ? onlyParam
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          : null;
        const matches = (path: string) =>
          !allow ||
          allow.some((p) => (p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p));

        const dynamic = await discoverDynamic();
        const all = [...STATIC_ROUTES, ...dynamic].filter((r) => matches(r.path));
        const results = await Promise.all(all.map(checkOne));
        const passing = results.filter((r) => r.ok).length;
        return Response.json(
          { ok: passing === results.length, count: results.length, passing, results, allow },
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
