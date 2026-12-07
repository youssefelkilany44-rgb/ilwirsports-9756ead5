/**
 * Internal-link gating for programmatic locale sport-city pages.
 *
 * /markets and the PageLocaleSwitcher must never link a URL that answers
 * 404/410 or renders a noindex thin shell (GSC: 1,046 crawled-not-indexed
 * locale variants, plus 137 dead links from /markets alone on 2026-12-07).
 *
 * The rule here mirrors the page policy exactly: a locale city page is
 * linkable only when it would render 200 AND pass hasCitySeoContent with
 * the same public data the page loader reads (sessions, clubs, tournaments,
 * profiles). Anything else is not linked.
 */
import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SUPPORTED_CITY_SLUGS, SUPPORTED_SPORT_SLUGS } from "@/lib/seo-public.functions";
import { countryForLegacyCitySlug } from "@/lib/seo-i18n";

export type IndexableSportCityLink = {
  sportSlug: string;
  citySlug: string;
  country: string;
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const SUPPORTED_CITY_SET = new Set(SUPPORTED_CITY_SLUGS);

function toSupportedCitySlug(rawCity: string | null | undefined): string | null {
  if (!rawCity) return null;
  const slug = slugify(rawCity);
  return SUPPORTED_CITY_SET.has(slug) ? slug : null;
}

/**
 * Content-backed (sport, city) pairs across every supported city, computed
 * from the same public tables the city-page loader reads. Degrades to an
 * empty list on any failure: /markets then shows locale homes only and
 * never fabricates a dead link.
 */
export const getIndexableSportCityLinks = createServerFn({ method: "GET" }).handler(
  async (): Promise<IndexableSportCityLink[]> => {
    try {
      const nowIso = new Date().toISOString();
      const [sportsRes, sessionsRes, clubsRes, tournamentsRes, profilesRes] = await Promise.all([
        supabaseAdmin.from("sports").select("id, name"),
        supabaseAdmin
          .from("sessions")
          .select("city, sport_id")
          .eq("visibility", "public")
          .eq("status", "scheduled")
          .gte("start_at", nowIso)
          .limit(2000),
        supabaseAdmin.from("clubs").select("city, sport_id").eq("is_public", true).limit(2000),
        supabaseAdmin.from("tournaments").select("city").eq("is_public", true).limit(1000),
        supabaseAdmin.from("profiles").select("city").eq("is_public", true).limit(2000),
      ]);
      const sportSlugById = new Map<string, string>(
        (sportsRes.data ?? []).map((r) => [r.id as string, slugify(r.name as string)]),
      );
      // Matches getCitySeoData/hasCitySeoContent: sessions and clubs are
      // sport-filtered; tournaments and profiles are city-wide.
      const citySport = new Set<string>();
      const cityWide = new Set<string>();
      for (const r of sessionsRes.data ?? []) {
        const c = toSupportedCitySlug(r.city as string | null);
        const s = r.sport_id ? sportSlugById.get(r.sport_id as string) : null;
        if (c && s) citySport.add(`${s}|${c}`);
      }
      for (const r of clubsRes.data ?? []) {
        const c = toSupportedCitySlug(r.city as string | null);
        const s = r.sport_id ? sportSlugById.get(r.sport_id as string) : null;
        if (c && s) citySport.add(`${s}|${c}`);
      }
      for (const r of tournamentsRes.data ?? []) {
        const c = toSupportedCitySlug(r.city as string | null);
        if (c) cityWide.add(c);
      }
      for (const r of profilesRes.data ?? []) {
        const c = toSupportedCitySlug(r.city as string | null);
        if (c) cityWide.add(c);
      }
      const out: IndexableSportCityLink[] = [];
      for (const citySlug of SUPPORTED_CITY_SLUGS) {
        const country = countryForLegacyCitySlug(citySlug);
        if (!country) continue;
        for (const sportSlug of SUPPORTED_SPORT_SLUGS) {
          if (citySport.has(`${sportSlug}|${citySlug}`) || cityWide.has(citySlug)) {
            out.push({ sportSlug, citySlug, country });
          }
        }
      }
      return out;
    } catch {
      return [];
    }
  },
);

/** Pure gate for link lists: does this (sport, city, country) triple get a link? */
export function isIndexableSportCityLink(
  links: readonly IndexableSportCityLink[],
  sportSlug: string,
  citySlug: string,
  country: string,
): boolean {
  return links.some(
    (l) =>
      l.sportSlug === sportSlug.toLowerCase() &&
      l.citySlug === citySlug.toLowerCase() &&
      l.country === country,
  );
}
