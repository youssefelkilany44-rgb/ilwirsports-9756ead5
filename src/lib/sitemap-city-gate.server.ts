/**
 * Batched sitemap gate for the legacy flat city pages.
 *
 * Why this file exists: /sitemap-pages.xml used to answer "may this city
 * appear?" by calling the getCitySeoData server function once per city. Each
 * of those calls is a full city-page payload (~9 sequential queries) and, from
 * inside a server route handler, a self-referential server-function call.
 * Measured 2026-12-22: the same seven city pages fetched in parallel from
 * outside the app finish in 2.1-2.6s, while the sitemap doing the same seven
 * reads took 15.9s - so the cost was the call path and the query count, not
 * the data.
 *
 * This module asks only the question the sitemap needs - "is there anything
 * public behind this path?" - with one parallel batch covering every city at
 * once, and feeds the answer through the SAME hasCitySeoContent predicate the
 * city page uses for its noindex head. The gate cannot drift from the page
 * because both read the same function.
 *
 * Failure policy matches the route's existing contract: throw, so the handler
 * answers 503 rather than publishing a sitemap that silently dropped a city.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasCitySeoContent, type CitySeoContentLike } from "@/lib/city-seo-content";
import { hasCityEditorialBody } from "@/lib/city-editorial-gate";
import { buildHreflangAlternates } from "@/lib/seo-i18n";
import { slugToCityName, slugToSportName } from "@/lib/seo-public.functions";
import { CONDITIONAL_LEGACY_CITY_PAGES } from "@/lib/sitemap-legacy-city-policy";
import type { SitemapEntry } from "@/lib/sitemap-shared";

/**
 * Row cap per batch query. The gate only needs existence, so a handful of rows
 * per city is plenty; the cap exists so a runaway table cannot turn one query
 * into a slow full scan. Hitting it is treated as a failed read, never as a
 * partial answer - see assertNotTruncated.
 */
const ROW_CAP = 2000;

const GATED_PATHS = new Set<string>(CONDITIONAL_LEGACY_CITY_PAGES.map((p) => p.path));

/** PostgREST OR-filter matching a city name case-insensitively, as the page does with ilike. */
function cityMatch(cityNames: string[]): string {
  return cityNames
    .map((name) => `city.ilike."${name.replace(/"/g, "")}"`)
    .join(",");
}

function assertNotTruncated(label: string, rows: unknown[] | null): void {
  if (!rows) throw new Error(`City gate read failed: ${label}`);
  if (rows.length >= ROW_CAP) {
    throw new Error(`City gate read truncated at ${ROW_CAP}: ${label}`);
  }
}

type CityRow = { city: string | null; sport_id?: string | null };

function countByCity(rows: CityRow[] | null, cityNames: string[], sportId?: string | null) {
  const allowed = new Set(cityNames.map((c) => c.toLowerCase()));
  const counts = new Map<string, number>();
  for (const row of rows ?? []) {
    const city = (row.city ?? "").trim().toLowerCase();
    if (!allowed.has(city)) continue;
    if (sportId && row.sport_id !== sportId) continue;
    counts.set(city, (counts.get(city) ?? 0) + 1);
  }
  return counts;
}

/**
 * Drop-in replacement for resolveLegacyCitySitemapEntries: same entries, same
 * gate, same 41 -> 38 outcome today, one batch of queries instead of 63.
 */
export async function resolveLegacyCitySitemapEntriesBatched(
  staticEntries: readonly SitemapEntry[],
): Promise<SitemapEntry[]> {
  const ordinary = staticEntries.filter((entry) => !GATED_PATHS.has(entry.path));
  const present = CONDITIONAL_LEGACY_CITY_PAGES.filter((page) =>
    staticEntries.some((entry) => entry.path === page.path),
  );
  if (present.length === 0) return [...ordinary];

  const entryFor = (path: string): SitemapEntry | null =>
    staticEntries.find((entry) => entry.path === path) ?? null;

  /** An editorial body qualifies a page on its own, and such a page also lists
   *  its hreflang alternates - built by the same helper the page head uses. */
  const withAlternates = (path: string): SitemapEntry | null => {
    const found = entryFor(path);
    if (!found) return null;
    return {
      ...found,
      alternates: buildHreflangAlternates(path).map((a) => ({ hrefLang: a.hrefLang, href: a.href })),
    };
  };

  const editorial = present.filter((page) => hasCityEditorialBody(page.path));
  const needsData = present.filter((page) => !hasCityEditorialBody(page.path));

  const eligible: SitemapEntry[] = editorial
    .map((page) => withAlternates(page.path))
    .filter((entry): entry is SitemapEntry => entry !== null);

  // No city needs a database read: the sitemap is fully static right now.
  if (needsData.length === 0) return [...ordinary, ...eligible];

  const cityNames = [...new Set(needsData.map((page) => slugToCityName(page.citySlug)))];
  const nowIso = new Date().toISOString();
  const cities = cityMatch(cityNames);

  const [sportsRes, sessionsRes, clubsRes, tournamentsRes, profilesRes] = await Promise.all([
    supabaseAdmin.from("sports").select("id,name"),
    supabaseAdmin
      .from("sessions")
      .select("city,sport_id")
      .eq("visibility", "public")
      .eq("status", "scheduled")
      .gte("start_at", nowIso)
      .or(cities)
      .limit(ROW_CAP),
    supabaseAdmin.from("clubs").select("city,sport_id").eq("is_public", true).or(cities).limit(ROW_CAP),
    supabaseAdmin.from("tournaments").select("city").eq("is_public", true).or(cities).limit(ROW_CAP),
    supabaseAdmin
      .from("profiles")
      .select("city")
      .eq("is_public", true)
      .not("username", "is", null)
      .or(cities)
      .limit(ROW_CAP),
  ]);

  if (sportsRes.error) throw new Error("City gate read failed: sports");

  // The sports table is a small lookup; resolve name -> id in memory so the
  // match stays case-insensitive like the page's ilike lookup.
  const sportIdByName = new Map<string, string>();
  for (const row of (sportsRes.data ?? []) as { id: string; name: string }[]) {
    sportIdByName.set(row.name.trim().toLowerCase(), row.id);
  }

  assertNotTruncated("sessions", sessionsRes.data as CityRow[] | null);
  assertNotTruncated("clubs", clubsRes.data as CityRow[] | null);
  assertNotTruncated("tournaments", tournamentsRes.data as CityRow[] | null);
  assertNotTruncated("profiles", profilesRes.data as CityRow[] | null);

  const sessionRows = sessionsRes.data as CityRow[];
  const clubRows = clubsRes.data as CityRow[];
  const tournamentRows = tournamentsRes.data as CityRow[];
  const profileRows = profilesRes.data as CityRow[];

  for (const page of needsData) {
    const cityKey = slugToCityName(page.citySlug).toLowerCase();
    const sportId = sportIdByName.get(slugToSportName(page.sportSlug).toLowerCase()) ?? null;

    const sessions = countByCity(sessionRows, cityNames, sportId).get(cityKey) ?? 0;
    const clubs = countByCity(clubRows, cityNames, sportId).get(cityKey) ?? 0;
    const tournaments = countByCity(tournamentRows, cityNames).get(cityKey) ?? 0;
    const profiles = countByCity(profileRows, cityNames).get(cityKey) ?? 0;

    // hasCitySeoContent only reads counts and .length, so the arrays carry
    // length and nothing else on purpose: this is an existence test, not a
    // payload.
    const shape: CitySeoContentLike = {
      summary: { count: sessions, priceRanges: [] },
      sessions: new Array<unknown>(sessions),
      clubs: new Array<unknown>(clubs),
      tournaments: new Array<unknown>(tournaments),
      profiles: new Array<unknown>(profiles),
    };

    if (!hasCitySeoContent(shape, page.path)) continue;
    const found = entryFor(page.path);
    if (found) eligible.push(found);
  }

  return [...ordinary, ...eligible];
}
