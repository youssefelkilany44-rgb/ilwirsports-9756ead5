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

const SEO_COVERAGE_CACHE_TTL_MS = 120_000;
const seoCoverageCache = new Map<string, { at: number; body: string }>();

export const Route = createFileRoute("/api/public/seo-coverage")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        // Require staff/admin bearer auth or shared audit token unless ?only is a single static path
        const authHeader = request.headers.get("authorization") ?? "";
        const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        let isStaff = false;
        if (token) {
          try {
            const { data } = await supabaseAdmin.auth.getUser(token);
            if (data?.user?.id) {
              const { data: role } = await (supabaseAdmin as any).rpc("has_role", {
                _user_id: data.user.id,
                _role: "admin",
              });
              isStaff = role === true;
            }
          } catch {
            isStaff = false;
          }
        }
        if (!isStaff) {
          return Response.json(
            { ok: false, error: "Staff authentication required for SEO coverage crawl." },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          );
        }
        // ?only=/blog,/sports-malaysia,/tournament/*,/u/*
        const onlyParam = url.searchParams.get("only");
        const cacheKey = onlyParam ?? "__all__";
        const cached = seoCoverageCache.get(cacheKey);
        if (cached && Date.now() - cached.at < SEO_COVERAGE_CACHE_TTL_MS) {
          return new Response(cached.body, {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "private, max-age=120",
            },
          });
        }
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
        const payload = JSON.stringify({ ok: passing === results.length, count: results.length, passing, results, allow });
        seoCoverageCache.set(cacheKey, { at: Date.now(), body: payload });
        return new Response(payload, {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "private, max-age=120",
          },
        });
      },
    },
  },
});
