/**
 * Public, anon-readable server functions for SEO surfaces.
 *
 * All reads use supabaseAdmin scoped via WHERE (is_public = true / public
 * visibility) with strict column projection. NO emails, phones, private
 * members, or PII are ever returned.
 *
 * These power /[sport]-[city], /club/$slug, /tournament/$id, and the
 * sitemap. Loaders on PUBLIC routes must call these — never
 * requireSupabaseAuth (SSR/prerender has no bearer token).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { pickCanonicalClubs } from "@/lib/club-canonical";
import { selectCityEditorialLinks, type CityEditorialCandidate } from "@/lib/city-editorial-links";
import { listPublicLeagueTeams } from "@/lib/public-league-teams";

// ---------- shared shapes ----------

export interface PublicClubLite {
  slug: string;
  name: string;
  logo_url: string | null;
  banner_url: string | null;
  city: string | null;
  region: string | null;
  sport: string | null;
  member_count: number;
  tags: string[];
}

export interface PublicSessionLite {
  id: string;
  slug: string | null;
  title: string;
  venue_name: string | null;
  city: string | null;
  start_at: string;
  fee_cents: number;
  currency: string;
  capacity: number;
  sport: string | null;
  lat: number | null;
  lng: number | null;
}

export interface PublicTournamentLite {
  id: string;
  name: string;
  city: string | null;
  starts_at: string | null;
  ends_at: string | null;
  banner_url: string | null;
  format: string;
  max_teams: number;
}

export interface PublicProfileLite {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  city: string | null;
  bio_public: string | null;
  tier: "pro" | "elite" | null;
}

// ---------- city page ----------

const CityInput = z.object({
  sportSlug: z.string().min(1).max(40),
  citySlug: z.string().min(1).max(60),
});

export type CitySessionSummary = {
  count: number;
  priceRanges: Array<{ currency: string; count: number; minFeeCents: number; maxFeeCents: number }>;
};

/** Narrow, paged price reads keep the display limit from becoming an invented market-wide range. */
async function readCitySessionSummary(sportId: string, city: string, nowIso: string): Promise<CitySessionSummary> {
  const ranges = new Map<string, CitySessionSummary["priceRanges"][number]>();
  let offset = 0;
  let total: number | null = null;
  do {
    const { data: rows, count, error } = await supabaseAdmin.from("sessions")
      .select("fee_cents,currency", { count: "exact" })
      .eq("visibility", "public").eq("status", "scheduled").eq("sport_id", sportId)
      .ilike("city", city).gte("start_at", nowIso).order("id", { ascending: true })
      .range(offset, offset + 499);
    if (error || count === null || !rows || (rows.length === 0 && offset < count)) {
      throw new Error("City session summary unavailable");
    }
    // Refuse a changing page count instead of publishing a partial aggregate.
    if (total !== null && total !== count) throw new Error("City session summary changed while reading");
    total = count;
    for (const row of rows) {
      if (!Number.isSafeInteger(row.fee_cents) || row.fee_cents < 0) continue;
      const currency = typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
      if (!/^[A-Z]{3}$/.test(currency)) continue;
      const range = ranges.get(currency);
      if (range) {
        range.count += 1;
        range.minFeeCents = Math.min(range.minFeeCents, row.fee_cents);
        range.maxFeeCents = Math.max(range.maxFeeCents, row.fee_cents);
      } else ranges.set(currency, { currency, count: 1, minFeeCents: row.fee_cents, maxFeeCents: row.fee_cents });
    }
    offset += rows.length;
  } while (offset < (total ?? 0));
  return { count: total ?? 0, priceRanges: [...ranges.values()].sort((a, b) => a.currency.localeCompare(b.currency)) };
}

export const getCitySeoData = createServerFn({ method: "GET" })
  .inputValidator((d: { sportSlug: string; citySlug: string }) => CityInput.parse(d))
  .handler(async ({ data }) => {
    const cityHuman = slugToCityName(data.citySlug);
    const sportHuman = slugToSportName(data.sportSlug);
    // Degraded payload — an SEO hub must never 500 (crawler-facing). If the
    // DB or the admin client (lazy Proxy, throws at construction when the
    // service key is missing) fails, return the shell with empty lists so
    // the route renders its empty state instead of a white error page.
    const degraded = {
      sport: sportHuman,
      city: cityHuman,
      sportSlug: data.sportSlug,
      citySlug: data.citySlug,
      clubs: [],
      sessions: [],
      tournaments: [],
      profiles: [],
      trendingSports: [],
      editorialGuides: [] as ReturnType<typeof selectCityEditorialLinks>,
      summary: { count: 0, priceRanges: [] } as CitySessionSummary,
    };
    try {
    // Lookup sport id
    const { data: sportRow, error: sportError } = await supabaseAdmin
      .from("sports")
      .select("id, name")
      .ilike("name", sportHuman)
      .maybeSingle();
    const sportId = sportRow?.id ?? null;
    if (sportError || !sportId) return degraded;

    // Google can discover a new eligible guide through a crawlable HTML link
    // on a related city hub, not only through its sitemap. Run this bounded
    // public CMS read in parallel with the existing city queries; a failed or
    // slow editorial lookup must not turn the city page into an SSR failure.
    const editorialGuidesPromise = supabaseAdmin.from("articles")
      .select("slug,title,city,country_code,status,session_id,product_id,metadata")
      .eq("status", "published").eq("sport_slug", data.sportSlug)
      .eq("country_code", "MY").is("session_id", null).is("product_id", null)
      .contains("metadata", { indexable: true })
      .order("published_at", { ascending: false }).limit(12)
      .abortSignal(AbortSignal.timeout(1_500))
      .then(({ data: rows, error }) => error ? [] :
        selectCityEditorialLinks((rows ?? []) as CityEditorialCandidate[], cityHuman),
        () => [] as ReturnType<typeof selectCityEditorialLinks>);

    // Public clubs in this city + sport
    const clubsQ = supabaseAdmin
      .from("clubs")
      .select("slug,name,logo_url,banner_url,city,region,member_count,tags,sport_id")
      .eq("is_public", true)
      .ilike("city", cityHuman)
      .limit(12);
    if (sportId) clubsQ.eq("sport_id", sportId);
    const { data: clubsRaw } = await clubsQ;

    // Public upcoming sessions for sport + city
    const nowIso = new Date().toISOString();
    const sessionsQ = supabaseAdmin
      .from("sessions")
      .select("id,slug,title,venue_name,city,start_at,fee_cents,currency,capacity,sport_id,lat,lng")
      .eq("visibility", "public")
      .eq("status", "scheduled")
      .ilike("city", cityHuman)
      .gte("start_at", nowIso)
      .order("start_at", { ascending: true })
      .limit(10);
    if (sportId) sessionsQ.eq("sport_id", sportId);
    const { data: sessionsRaw, error: sessionsError } = await sessionsQ;
    if (sessionsError) throw new Error("City sessions unavailable");
    const summary = await readCitySessionSummary(sportId, cityHuman, nowIso);

    // Public tournaments in this city (sport derives via club_id; we soft-match)
    const { data: tournamentsRaw } = await supabaseAdmin
      .from("tournaments")
      .select("id,name,city,starts_at,ends_at,banner_url,format,max_teams")
      .eq("is_public", true)
      .ilike("city", cityHuman)
      .order("starts_at", { ascending: true })
      .limit(6);

    // Public hosts/athletes in this city
    const { data: profilesRaw } = await supabaseAdmin
      .from("profiles")
      .select("id,username,display_name,avatar_url,city,bio_public")
      .eq("is_public", true)
      .ilike("city", cityHuman)
      .not("username", "is", null)
      .limit(8);

    // Join active memberships for gold/emerald ring rendering
    const profileIds = (profilesRaw ?? []).map((p: any) => p.id).filter(Boolean);
    const tierByUser: Record<string, "pro" | "elite" | null> = {};
    if (profileIds.length) {
      const { data: memRows } = await supabaseAdmin
        .from("memberships")
        .select("user_id,tier,status")
        .in("user_id", profileIds)
        .eq("status", "active");
      for (const r of (memRows as any[]) ?? []) {
        const t =
          r.tier === "elite" ? "elite" : r.tier === "pro" || r.tier === "plus" ? "pro" : null;
        if (t && tierByUser[r.user_id] !== "elite") tierByUser[r.user_id] = t;
      }
    }

    // Trending sports (other sports active in this city)
    const { data: otherSports } = await supabaseAdmin
      .from("clubs")
      .select("sport_id")
      .eq("is_public", true)
      .ilike("city", cityHuman)
      .not("sport_id", "is", null)
      .limit(50);
    const trending = await buildTrendingSports(
      otherSports?.map((r) => r.sport_id as string) ?? [],
      sportId,
    );
    const editorialGuides = await editorialGuidesPromise;

    return {
      sport: sportHuman,
      city: cityHuman,
      sportSlug: data.sportSlug,
      citySlug: data.citySlug,
      summary,
      clubs: (clubsRaw ?? []).map(
        (c): PublicClubLite => ({
          slug: c.slug,
          name: c.name,
          logo_url: c.logo_url,
          banner_url: c.banner_url,
          city: c.city,
          region: c.region,
          sport: sportHuman,
          member_count: c.member_count ?? 0,
          tags: c.tags ?? [],
        }),
      ),
      sessions: (sessionsRaw ?? []).map(
        (s): PublicSessionLite => ({
          id: s.id,
          slug: s.slug,
          title: s.title,
          venue_name: s.venue_name,
          city: s.city,
          start_at: s.start_at,
          fee_cents: s.fee_cents ?? 0,
          currency: s.currency ?? "MYR",
          capacity: s.capacity ?? 0,
          sport: sportHuman,
          lat: (s as { lat: number | null }).lat ?? null,
          lng: (s as { lng: number | null }).lng ?? null,
        }),
      ),
      tournaments: (tournamentsRaw ?? []) as PublicTournamentLite[],
      profiles: (profilesRaw ?? []).map(
        (p: any): PublicProfileLite => ({
          username: p.username,
          display_name: p.display_name,
          avatar_url: p.avatar_url,
          city: p.city,
          bio_public: p.bio_public,
          tier: tierByUser[p.id] ?? null,
        }),
      ),
      trendingSports: trending,
      editorialGuides,
    };
    } catch (err) {
      console.error("[getCitySeoData] degraded fallback", err);
      return degraded;
    }
  });

async function buildTrendingSports(sportIds: string[], excludeId: string | null) {
  if (!sportIds.length) return [] as { name: string; slug: string; count: number }[];
  const counts = new Map<string, number>();
  for (const id of sportIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  if (excludeId) counts.delete(excludeId);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (!top.length) return [];
  const { data } = await supabaseAdmin
    .from("sports")
    .select("id,name")
    .in(
      "id",
      top.map(([id]) => id),
    );
  return (data ?? []).map((s) => ({
    name: s.name,
    slug: sportNameToSlug(s.name),
    count: counts.get(s.id) ?? 0,
  }));
}

// ---------- club page ----------

export const getPublicClub = createServerFn({ method: "GET" })
  .inputValidator((d: { slug: string }) =>
    z
      .object({
        slug: z
          .string()
          .min(1)
          .max(80)
          .regex(/^[a-z0-9-]+$/i),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    try {
    const { data: club } = await supabaseAdmin
      .from("clubs")
      .select(
        "id,slug,name,description,logo_url,banner_url,city,region,member_count,tags,sport_id,is_recruiting,join_policy,created_at,listing_kind,verified",
      )
      .eq("slug", data.slug)
      .eq("is_public", true)
      .maybeSingle();
    if (!club) return null;

    const [{ data: sport }, { data: upcoming }, { data: tournaments }] = await Promise.all([
      club.sport_id
        ? supabaseAdmin.from("sports").select("name").eq("id", club.sport_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabaseAdmin
        .from("sessions")
        .select("id,slug,title,venue_name,city,start_at,fee_cents,currency,capacity,lat,lng")
        .eq("club_id", club.id)
        .eq("visibility", "public")
        .eq("status", "scheduled")
        .gte("start_at", new Date().toISOString())
        .order("start_at", { ascending: true })
        .limit(8),
      supabaseAdmin
        .from("tournaments")
        .select("id,name,city,starts_at,ends_at,banner_url,format,max_teams")
        .eq("club_id", club.id)
        .eq("is_public", true)
        .order("starts_at", { ascending: true })
        .limit(6),
    ]);

    // Two generations of seeded clubs left duplicate rows sharing a name, each
    // self-canonicalising, so search engines saw two competing canonicals for
    // the same club. Point every twin at one winner. See @/lib/club-canonical.
    const { data: twins } = await supabaseAdmin
      .from("clubs")
      .select("id, slug, name, city, updated_at, sports(slug)")
      .eq("name", club.name)
      .eq("is_public", true)
      .limit(20);
    const canonicalSlug =
      pickCanonicalClubs(
        (twins ?? []).map((c: any) => ({
          id: c.id,
          slug: c.slug,
          name: c.name ?? "",
          city: c.city ?? null,
          sportSlug: c.sports?.slug ?? null,
          updatedAt: c.updated_at ?? null,
        })),
      ).find((c) => c.name.trim().toLowerCase() === club.name.trim().toLowerCase())?.slug ??
      club.slug;

    // "Competing in" — the club's teams in live/open Team League seasons, with
    // their current table position. Every team row comes from the
    // list_public_league_teams RPC — never a direct league_teams read (that
    // table's only SELECT policy is "captain reads own"; the RPC is the
    // public projection). Position is derived from league_standings, which is
    // readable by all, sorted by the same points/GD/GF order the table uses.
    type CompetingIn = {
      league_id: string;
      league_name: string;
      season_id: string;
      season_name: string;
      team_id: string;
      team_name: string;
      position: number | null;
      played: number;
      points: number;
    };
    const competingIn: CompetingIn[] = [];
    {
      const allTeams = await listPublicLeagueTeams(supabaseAdmin, {}).catch(
        () => [] as Awaited<ReturnType<typeof listPublicLeagueTeams>>,
      );
      const clubTeams = allTeams.filter(
        (t) => t.club_id === club.id && (t.status === "active" || t.status === "open"),
      );
      const seasonIds = [...new Set(clubTeams.map((t) => t.season_id))];
      const seasonMeta = seasonIds.length
        ? (
            await supabaseAdmin
              .from("league_seasons")
              .select("id, name, status, league:leagues(id, name)")
              .in("id", seasonIds)
          ).data ?? []
        : [];
      for (const t of clubTeams) {
        const s = (seasonMeta as any[]).find((row) => row.id === t.season_id);
        const league = s?.league as { id: string; name: string } | null;
        // Position within this season's table (points/GD/GF, as the standings
        // tab sorts). No standings yet → position stays null and the row says
        // so honestly instead of inventing a rank.
        const { data: st } = await supabaseAdmin
          .from("league_standings")
          .select("team_id, played, won, drawn, lost, goals_for, goals_against, points")
          .eq("season_id", t.season_id);
        const sorted = [...(st ?? [])].sort((a: any, b: any) => {
          if (b.points !== a.points) return b.points - a.points;
          const gdA = a.goals_for - a.goals_against,
            gdB = b.goals_for - b.goals_against;
          if (gdB !== gdA) return gdB - gdA;
          return b.goals_for - a.goals_for;
        });
        const mine = sorted.find((r: any) => r.team_id === t.id);
        competingIn.push({
          league_id: league?.id ?? "",
          league_name: league?.name ?? "",
          season_id: t.season_id,
          season_name: s?.name ?? "",
          team_id: t.id,
          team_name: t.name,
          position: mine ? sorted.findIndex((r: any) => r.team_id === t.id) + 1 : null,
          played: mine?.played ?? 0,
          points: mine?.points ?? 0,
        });
      }
    }

    return {
      club: {
        ...club,
        sport: sport?.name ?? null,
        /** The slug that owns this club's canonical URL — may not be its own. */
        canonical_slug: canonicalSlug,
      },
      sessions: (upcoming ?? []).map(
        (s): PublicSessionLite => ({
          id: s.id,
          slug: s.slug,
          title: s.title,
          venue_name: s.venue_name,
          city: s.city,
          start_at: s.start_at,
          fee_cents: s.fee_cents ?? 0,
          currency: s.currency ?? "MYR",
          capacity: s.capacity ?? 0,
          sport: sport?.name ?? null,
          lat: (s as { lat: number | null }).lat ?? null,
          lng: (s as { lng: number | null }).lng ?? null,
        }),
      ),
      tournaments: (tournaments ?? []) as PublicTournamentLite[],
      competingIn,
    };
    } catch (err) {
      // A club page must never 500 — the construction-time throw of the
      // lazy admin Proxy follows the same path as a DB outage. Null lets
      // the route render its not-found shell instead of a white error page.
      console.error("[getPublicClub] degraded to null", err);
      return null;
    }
  });

// ---------- tournament page ----------

export const getPublicTournament = createServerFn({ method: "GET" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    try {
    const { data: t } = await supabaseAdmin
      .from("tournaments")
      .select(
        "id,name,description,banner_url,starts_at,ends_at,registration_closes_at,fee_cents,format,status,max_teams,city,club_id",
      )
      .eq("id", data.id)
      .eq("is_public", true)
      .maybeSingle();
    if (!t) return null;

    const { data: club } = t.club_id
      ? await supabaseAdmin
          .from("clubs")
          .select("slug,name,logo_url,city,is_public")
          .eq("id", t.club_id)
          .maybeSingle()
      : { data: null };

    return {
      tournament: t,
      club: club && club.is_public ? club : null,
    };
    } catch (err) {
      console.error("[getPublicTournament] degraded to null", err);
      return null;
    }
  });

// ---------- public profile head data ----------

export const getPublicProfileLite = createServerFn({ method: "GET" })
  .inputValidator((d: { username: string }) =>
    z.object({ username: z.string().min(1).max(60) }).parse(d),
  )
  .handler(async ({ data }) => {
    try {
    const { data: p } = await supabaseAdmin
      .from("profiles")
      .select("id,username,display_name,avatar_url,city,bio_public,is_public")
      .ilike("username", data.username)
      .maybeSingle();
    if (!p || !p.is_public) return null;
    return p;
    } catch (err) {
      console.error("[getPublicProfileLite] degraded to null", err);
      return null;
    }
  });

// ---------- helpers ----------

const CITY_NAME_MAP: Record<string, string> = {
  "kuala-lumpur": "Kuala Lumpur",
  "petaling-jaya": "Petaling Jaya",
  "subang-jaya": "Subang Jaya",
  subang: "Subang",
  "shah-alam": "Shah Alam",
  "mont-kiara": "Mont Kiara",
  cyberjaya: "Cyberjaya",
  putrajaya: "Putrajaya",
  ampang: "Ampang",
  cheras: "Cheras",
  klang: "Klang",
  "johor-bahru": "Johor Bahru",
  penang: "Penang",
  "george-town": "George Town",
  ipoh: "Ipoh",
  kuching: "Kuching",
  "kota-kinabalu": "Kota Kinabalu",
  malacca: "Malacca",
  seremban: "Seremban",
  kajang: "Kajang",
  damansara: "Damansara",
  bangsar: "Bangsar",
  setapak: "Setapak",
  "sri-hartamas": "Sri Hartamas",
  // UK cities — added for UK SEO expansion
  london: "London",
  manchester: "Manchester",
  birmingham: "Birmingham",
  liverpool: "Liverpool",
  leeds: "Leeds",
  glasgow: "Glasgow",
  edinburgh: "Edinburgh",
  bristol: "Bristol",
  nottingham: "Nottingham",
  sheffield: "Sheffield",
  cardiff: "Cardiff",
  newcastle: "Newcastle",
  southampton: "Southampton",
  coventry: "Coventry",
  leicester: "Leicester",
};

function slugToCityName(slug: string): string {
  return (
    CITY_NAME_MAP[slug.toLowerCase()] ??
    slug
      .split("-")
      .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
      .join(" ")
  );
}

function slugToSportName(slug: string): string {
  const m: Record<string, string> = {
    futsal: "Futsal",
    badminton: "Badminton",
    padel: "Padel",
    pickleball: "Pickleball",
    football: "Football",
    basketball: "Basketball",
    tennis: "Tennis",
    squash: "Squash",
    volleyball: "Volleyball",
    running: "Running",
    cycling: "Cycling",
    golf: "Golf",
  };
  return m[slug.toLowerCase()] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}

function sportNameToSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// Exported for sitemap + landing route validation
export const SUPPORTED_SPORT_SLUGS = [
  "futsal",
  "badminton",
  "padel",
  "pickleball",
  "football",
  "basketball",
  "tennis",
  "squash",
  "volleyball",
  "running",
  "cycling",
  "golf",
] as const;

export const SUPPORTED_CITY_SLUGS = Object.keys(CITY_NAME_MAP);

export function parseSportCitySlug(slug: string): { sportSlug: string; citySlug: string } | null {
  if (!/^[a-z]+-[a-z][a-z0-9-]*$/i.test(slug)) return null;
  const lower = slug.toLowerCase();
  for (const sport of SUPPORTED_SPORT_SLUGS) {
    const prefix = `${sport}-`;
    if (lower.startsWith(prefix)) {
      const city = lower.slice(prefix.length);
      if (SUPPORTED_CITY_SLUGS.includes(city)) {
        return { sportSlug: sport, citySlug: city };
      }
    }
  }
  return null;
}

export { isSubstantialClub } from "@/lib/club-seo-substance";

export function isSubstantialVenue(venue: {
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  sessionsCount?: number;
}): boolean {
  if (typeof venue.sessionsCount === "number" && venue.sessionsCount > 0) return true;
  if (
    typeof venue.address === "string" &&
    venue.address.trim().length >= 10 &&
    typeof venue.lat === "number" &&
    typeof venue.lng === "number"
  ) {
    return true;
  }
  return false;
}

export { slugToCityName, slugToSportName, sportNameToSlug };
