import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { haversineKm, rankVenues, searchVenues, type VenueRow } from "@/lib/venues-utils";

const SearchInput = z.object({
  sportId: z.string().uuid().nullish(),
  q: z.string().max(120).optional().default(""),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullish(),
  city: z.string().max(80).nullish(),
  limit: z.number().int().min(1).max(80).optional().default(40),
});

type RawVenue = {
  id: string;
  name: string;
  slug: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country?: string | null;
  lat: number | null;
  lng: number | null;
  indoor: boolean;
  popularity_score: number;
  image_url: string | null;
  source: "seed" | "host";
  nickname?: string | null;
  is_private?: boolean | null;
  photo_url?: string | null;
  precision?: string | null;
  area_label?: string | null;
  created_by?: string | null;
  featured?: boolean | null;
  verified?: boolean | null;
  venue_sports: { sports: { slug: string } | null }[] | null;
};

const VENUE_COLS =
  "id,name,slug,address,city,state,country,lat,lng,indoor,popularity_score,image_url,source," +
  "nickname,is_private,photo_url,precision,area_label,created_by,featured,verified";

function mapVenue(v: RawVenue): VenueRow {
  return {
    id: v.id,
    name: v.name,
    slug: v.slug,
    address: v.address,
    city: v.city,
    state: v.state,
    country: v.country ?? null,
    lat: v.lat,
    lng: v.lng,
    indoor: v.indoor,
    popularity_score: v.popularity_score ?? 0,
    image_url: v.image_url,
    source: v.source,
    nickname: v.nickname ?? null,
    is_private: v.is_private ?? false,
    photo_url: v.photo_url ?? null,
    precision: (v.precision as any) ?? "exact",
    area_label: v.area_label ?? null,
    created_by: v.created_by ?? null,
    sport_slugs: (v.venue_sports ?? [])
      .map((vs) => vs.sports?.slug)
      .filter((s): s is string => !!s),
    featured: v.featured ?? false,
    verified: v.verified ?? false,
  };
}

/**
 * Vocabulary per sport, used when a venue has no `venue_sports` link.
 * Deliberately small and in the languages people actually type in Malaysia.
 * This is the bridge that makes the seeded directory reachable by category today,
 * without waiting for a venue_sports backfill.
 */
const SPORT_QUERY_SYNONYMS: Record<string, string[]> = {
  football: ["football", "bola sepak", "padang", "padang bola", "soccer", "field", "pitch", "futsal"],
  futsal: ["futsal", "futsal court", "court", "padang futsal"],
  basketball: ["basketball", "bola keranjang", "court", "hoops"],
  badminton: ["badminton", "badminton court", "shuttle", "shuttlers"],
  running: ["running", "run", "lari", "track", "treadmill"],
  cycling: ["cycling", "basikal", "bike", "bicycle", "velodrome"],
};

function matchesSportVocabulary(v: VenueRow, slug: string): boolean {
  const words = SPORT_QUERY_SYNONYMS[slug.toLowerCase()] ?? [slug.toLowerCase()];
  const haystack = `${v.name ?? ""} ${(v as any).address ?? ""}`.toLowerCase();
  return words.some((w) => w.length >= 4 && haystack.includes(w));
}

export const searchVenuesFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SearchInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;

    // venue_sports is a link table and it can be empty - it is empty today. An inner join
    // against it returns zero venues for every sport, which is how a category search ends up
    // showing web results from other states instead of the directory. Read venues first,
    // resolve the sport in code, and match on the link OR on the sport's own vocabulary.
    const baseSelect = `${VENUE_COLS},venue_sports(sports(slug))`;

    const normCountry = data.country ? data.country.toLowerCase() : null;

    // Resolve the requested sport's slug once, so the filter below can match either the
    // link table or the vocabulary. A missing sport is not an error: it means no filter.
    let requestedSportSlug: string | null = null;
    if (data.sportId) {
      const { data: sportRow } = await supabase
        .from("sports")
        .select("slug")
        .eq("id", data.sportId)
        .maybeSingle();
      requestedSportSlug = (sportRow as { slug?: string } | null)?.slug ?? null;
    }

    let query = supabase.from("venues").select(baseSelect).eq("is_active", true);
    if (normCountry) query = query.eq("country", normCountry);

    let { data: rows, error } = await query.limit(200);
    if (error) {
      console.error("[searchVenuesFn] db error", error);
      return {
        venues: [] as VenueRow[],
        meta: {
          regionFallback: false,
          requestedCountry: normCountry,
          requestedCity: data.city ?? null,
          sportId: data.sportId ?? null,
          primaryCount: 0,
          fallbackCount: 0,
        },
      };
    }

    const applySportFilter = (input: RawVenue[] | null | undefined): RawVenue[] => {
      const list = (input ?? []) as RawVenue[];
      if (!requestedSportSlug) return list;
      return list.filter((v) => {
        const linked = (v.venue_sports ?? []).some(
          (vs) => vs.sports?.slug === requestedSportSlug,
        );
        // A linked venue always qualifies. An unlinked venue qualifies on vocabulary, which is
        // the only path that works while venue_sports is empty.
        return linked || matchesSportVocabulary(mapVenue(v), requestedSportSlug as string);
      });
    };
    rows = applySportFilter(rows);

    const primaryCount = rows?.length ?? 0;
    let regionFallback = false;
    let fallbackCount = 0;
    let fallbackScope: "ecosystem" | "global" | null = null;

    // Cascade: country → ecosystem → global. No hardcoded country list.
    if (normCountry && primaryCount === 0) {
      const { data: ecoRow } = await supabase
        .from("venues")
        .select("ecosystem")
        .eq("country", normCountry)
        .not("ecosystem", "is", null)
        .limit(1)
        .maybeSingle();
      const ecosystem = (ecoRow as any)?.ecosystem ?? null;

      if (ecosystem) {
        let eco = supabase
          .from("venues")
          .select(baseSelect)
          .eq("is_active", true)
          .eq("ecosystem", ecosystem);
        const { data: ecoRows } = await eco.limit(200);
        const ecoFiltered = applySportFilter(ecoRows);
        if (ecoFiltered.length > 0) {
          rows = ecoFiltered;
          regionFallback = true;
          fallbackCount = ecoFiltered.length;
          fallbackScope = "ecosystem";
        }
      }

      if (!fallbackScope) {
        let fb = supabase.from("venues").select(baseSelect).eq("is_active", true);
        const { data: fbRows } = await fb.limit(200);
        rows = applySportFilter(fbRows);
        regionFallback = true;
        fallbackCount = rows.length;
        fallbackScope = "global";
      }
    }

    // Two active rows for the same ground split results and split popularity counts.
    // Same name within ~150 m is one venue; keep the verified row.
    const deduped: RawVenue[] = [];
    for (const v of (rows ?? []) as RawVenue[]) {
      const twin = deduped.findIndex(
        (d) =>
          (d.name ?? "").trim().toLowerCase() === (v.name ?? "").trim().toLowerCase() &&
          d.lat != null && d.lng != null && v.lat != null && v.lng != null &&
          haversineKm({ lat: d.lat, lng: d.lng }, { lat: v.lat, lng: v.lng }) < 0.15,
      );
      if (twin === -1) { deduped.push(v); continue; }
      if (!deduped[twin].verified && v.verified) deduped[twin] = v;
    }

    let mapped = deduped.map(mapVenue);
    if (data.q) mapped = searchVenues(mapped, data.q);
    const geo =
      typeof data.lat === "number" && typeof data.lng === "number"
        ? { lat: data.lat, lng: data.lng }
        : null;
    let ranked = rankVenues(mapped, geo);
    if (!geo && data.city) {
      const c = data.city.toLowerCase();
      ranked = ranked.sort((a, b) => {
        const ac = (a.city ?? "").toLowerCase() === c ? 1 : 0;
        const bc = (b.city ?? "").toLowerCase() === c ? 1 : 0;
        return bc - ac;
      });
    }
    const top = ranked.slice(0, data.limit);

    // Enrich with venue_signals (rollup table; refreshed by pg_cron hourly).
    // Used as a soft re-rank: featured first, then trending_score desc, then
    // the existing rank. Failures are non-fatal — discovery still returns rows.
    const signalsById: Record<
      string,
      {
        trending_score: number;
        popular_score: number;
        favorites_count: number;
        sessions_count: number;
      }
    > = {};
    try {
      if (top.length > 0) {
        const ids = top.map((v) => v.id);
        const { data: sigRows } = await supabase
          .from("venue_signals")
          .select("venue_id,trending_score,popular_score,favorites_count,sessions_count")
          .in("venue_id", ids);
        for (const r of (sigRows ?? []) as any[]) {
          signalsById[r.venue_id] = {
            trending_score: Number(r.trending_score ?? 0),
            popular_score: Number(r.popular_score ?? 0),
            favorites_count: r.favorites_count ?? 0,
            sessions_count: r.sessions_count ?? 0,
          };
        }
      }
    } catch (e) {
      console.warn("[searchVenuesFn] venue_signals enrich failed", e);
    }

    // Distance is primary. Featured is paid placement, not a global winner: it used to sort
    // ahead of the order rankVenues produced, so a featured venue 300 km away outranked the
    // ground down the road on a list labelled "near your device". Do not restore the old order
    // as a bug fix - the bound is deliberate.
    const bandKm = 25;
    const distOf = (v: VenueRow) =>
      geo && v.lat != null && v.lng != null ? haversineKm(geo, { lat: v.lat, lng: v.lng }) : null;
    const indexOrder = new Map(top.map((v, i) => [v.id, i] as const));
    const reranked = [...top].sort((a, b) => {
      // Distance first: a venue in another state never outranks a local one.
      const da = distOf(a), db = distOf(b);
      if (da != null && db != null) {
        const bandA = Math.floor(da / bandKm), bandB = Math.floor(db / bandKm);
        if (bandA !== bandB) return bandA - bandB;
      }
      // Inside the same band, paid placement and popularity may reorder.
      const af = a.featured ? 1 : 0, bf = b.featured ? 1 : 0;
      if (af !== bf) return bf - af;
      const av = (a as any).verified ? 1 : 0, bv = (b as any).verified ? 1 : 0;
      if (av !== bv) return bv - av;
      const at = signalsById[a.id]?.trending_score ?? 0;
      const bt = signalsById[b.id]?.trending_score ?? 0;
      if (at !== bt) return bt - at;
      return (indexOrder.get(a.id) ?? 0) - (indexOrder.get(b.id) ?? 0);
    });

    return {
      venues: reranked,
      signals: signalsById,
      meta: {
        regionFallback,
        fallbackScope,
        requestedCountry: normCountry,
        requestedCity: data.city ?? null,
        sportId: data.sportId ?? null,
        primaryCount,
        fallbackCount,
        signalsCount: Object.keys(signalsById).length,
        // Never let web results pass as directory results: the caller labels them separately.
        directoryEmpty: reranked.length === 0,
        sportMatchedByVocabulary: requestedSportSlug !== null && primaryCount === 0,
      },
    };
  });

/* ───── Venue activity counts (real session + booking signal) ───── */

const ActivityInput = z.object({
  venueIds: z.array(z.string().uuid()).min(1).max(200),
  sportId: z.string().uuid().nullish(),
});

export type VenueActivityCount = {
  venue_id: string;
  session_count: number;
  booking_count: number;
  attendance_count: number;
  favorite_count: number;
  recent_session_count: number;
  repeat_host_count: number;
};

export const getVenueActivityCountsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => ActivityInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;
    const { data: rows, error } = await supabase.rpc("get_venue_activity_counts", {
      _venue_ids: data.venueIds,
      _sport_id: data.sportId ?? null,
    });
    if (error) {
      console.error("[getVenueActivityCountsFn]", error);
      return { counts: [] as VenueActivityCount[] };
    }
    const counts: VenueActivityCount[] = (rows ?? []).map((r: any) => ({
      venue_id: r.venue_id,
      session_count: Number(r.session_count ?? 0),
      booking_count: Number(r.booking_count ?? 0),
      attendance_count: Number(r.attendance_count ?? 0),
      favorite_count: Number(r.favorite_count ?? 0),
      recent_session_count: Number(r.recent_session_count ?? 0),
      repeat_host_count: Number(r.repeat_host_count ?? 0),
    }));
    return { counts };
  });

/* ───── Hybrid web venue search (Photon → Nominatim) ───── */

const WebSearchInput = z.object({
  q: z.string().min(1).max(120),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullish(),
  city: z.string().max(80).nullish(),
  limit: z.number().int().min(1).max(12).optional().default(8),
});

export type WebVenueResult = {
  place_id: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  lat: number;
  lng: number;
  category: string | null;
  /** Pre-computed when caller passed lat/lng — saves a client roundtrip. */
  distance_km: number | null;
  /** "photon" | "nominatim" — useful for analytics/dedup. */
  source: "photon" | "nominatim";
};

/** Photon = Komoot's OSM autocomplete: tolerant of partial input + typos. */
async function searchPhoton(args: {
  q: string;
  lat?: number | null;
  lng?: number | null;
  country?: string | null;
  limit: number;
}): Promise<WebVenueResult[]> {
  const url = new URL("https://photon.komoot.io/api");
  url.searchParams.set("q", args.q);
  url.searchParams.set("limit", String(args.limit));
  url.searchParams.set("lang", "en");
  if (typeof args.lat === "number" && typeof args.lng === "number") {
    url.searchParams.set("lat", String(args.lat));
    url.searchParams.set("lon", String(args.lng));
    url.searchParams.set("location_bias_scale", "0.3");
  }
  if (args.country) url.searchParams.set("osm_tag", "place,amenity,leisure,building");
  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "ILWIR/1.0 (https://ilwir.app)", Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json: any = await res.json();
    const features: any[] = Array.isArray(json?.features) ? json.features : [];
    const geo =
      typeof args.lat === "number" && typeof args.lng === "number"
        ? { lat: args.lat, lng: args.lng }
        : null;
    return features
      .map((f): WebVenueResult | null => {
        const coords = f?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return null;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const p = f.properties ?? {};
        if (args.country && p.countrycode && String(p.countrycode).toUpperCase() !== args.country) {
          // Soft-filter: include but rank lower handled by caller
        }
        const name: string =
          p.name ||
          [p.street, p.housenumber].filter(Boolean).join(" ") ||
          p.city ||
          p.country ||
          "Unnamed place";
        const addressParts = [p.street, p.housenumber, p.district, p.suburb]
          .filter(Boolean)
          .join(" ");
        return {
          place_id: `photon:${p.osm_type ?? "x"}:${p.osm_id ?? `${lat},${lng}`}`,
          name: String(name).slice(0, 120),
          address: addressParts || null,
          city: p.city || p.town || p.village || p.locality || null,
          state: p.state || null,
          country: p.countrycode ? String(p.countrycode).toUpperCase() : null,
          lat,
          lng,
          category: p.osm_value || p.osm_key || null,
          distance_km: geo ? haversineKm(geo, { lat, lng }) : null,
          source: "photon",
        };
      })
      .filter((x): x is WebVenueResult => x !== null);
  } catch (e) {
    console.warn("[searchPhoton] failed", e);
    return [];
  }
}

/** Nominatim fallback — broader, handles full addresses better than Photon. */
async function searchNominatim(args: {
  q: string;
  lat?: number | null;
  lng?: number | null;
  country?: string | null;
  limit: number;
}): Promise<WebVenueResult[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", args.q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("namedetails", "1");
  url.searchParams.set("limit", String(args.limit));
  if (args.country) url.searchParams.set("countrycodes", args.country.toLowerCase());
  if (typeof args.lat === "number" && typeof args.lng === "number") {
    const d = 0.5;
    url.searchParams.set(
      "viewbox",
      `${args.lng - d},${args.lat + d},${args.lng + d},${args.lat - d}`,
    );
    url.searchParams.set("bounded", "0");
  }
  try {
    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "ILWIR/1.0 (https://ilwir.app)", "Accept-Language": "en" },
    });
    if (!res.ok) return [];
    const raw: any[] = await res.json();
    const geo =
      typeof args.lat === "number" && typeof args.lng === "number"
        ? { lat: args.lat, lng: args.lng }
        : null;
    return (Array.isArray(raw) ? raw : [])
      .map((r): WebVenueResult | null => {
        const lat = Number(r.lat);
        const lng = Number(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const a = r.address ?? {};
        const name: string =
          r.namedetails?.name ||
          r.name ||
          (r.display_name ? String(r.display_name).split(",")[0] : "Unnamed");
        const addressParts = [a.road, a.house_number, a.neighbourhood, a.suburb]
          .filter(Boolean)
          .join(" ");
        return {
          place_id: `nom:${String(r.place_id ?? `${lat},${lng}`)}`,
          name: String(name).slice(0, 120),
          address: addressParts || r.display_name || null,
          city: a.city || a.town || a.village || a.suburb || a.municipality || null,
          state: a.state || a.region || null,
          country: a.country_code ? String(a.country_code).toUpperCase() : null,
          lat,
          lng,
          category: r.category || r.type || null,
          distance_km: geo ? haversineKm(geo, { lat, lng }) : null,
          source: "nominatim",
        };
      })
      .filter((x): x is WebVenueResult => x !== null);
  } catch (e) {
    console.warn("[searchNominatim] failed", e);
    return [];
  }
}

export const searchWebVenuesFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => WebSearchInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }) => {
    // Fire Photon first (autocomplete-quality). If thin, merge Nominatim.
    const photon = await searchPhoton({
      q: data.q,
      lat: data.lat,
      lng: data.lng,
      country: data.country,
      limit: data.limit,
    });

    let merged = photon;
    if (photon.length < Math.min(4, data.limit)) {
      const nom = await searchNominatim({
        q: data.q,
        lat: data.lat,
        lng: data.lng,
        country: data.country,
        limit: data.limit,
      });
      // De-dup by ~50m proximity
      const seen = new Set<string>();
      const key = (r: WebVenueResult) =>
        `${r.lat.toFixed(3)},${r.lng.toFixed(3)},${r.name.toLowerCase().slice(0, 16)}`;
      merged = [...photon, ...nom].filter((r) => {
        const k = key(r);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }

    // Soft country + city bias: same-country first, then same-city, then distance.
    if (data.country || data.city) {
      const cityLc = data.city?.toLowerCase() ?? null;
      merged.sort((a, b) => {
        if (data.country) {
          const ac = a.country === data.country ? 0 : 1;
          const bc = b.country === data.country ? 0 : 1;
          if (ac !== bc) return ac - bc;
        }
        if (cityLc) {
          const aa = (a.city ?? "").toLowerCase() === cityLc ? 0 : 1;
          const bb = (b.city ?? "").toLowerCase() === cityLc ? 0 : 1;
          if (aa !== bb) return aa - bb;
        }
        const ad = a.distance_km ?? Number.POSITIVE_INFINITY;
        const bd = b.distance_km ?? Number.POSITIVE_INFINITY;
        return ad - bd;
      });
    } else if (typeof data.lat === "number") {
      merged.sort(
        (a, b) =>
          (a.distance_km ?? Number.POSITIVE_INFINITY) - (b.distance_km ?? Number.POSITIVE_INFINITY),
      );
    }

    return { results: merged.slice(0, data.limit) };
  });

/* ───── AI fuzzy fallback (Lovable AI Gateway) ───── */

const AiSuggestInput = z.object({
  q: z.string().min(1).max(120),
  sportLabel: z.string().max(60).nullish(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullish(),
  city: z.string().max(80).nullish(),
});

export type AiVenueSuggestion = {
  name: string;
  hint: string;
};

export const aiSuggestVenuesFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => AiSuggestInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) return { suggestions: [] as AiVenueSuggestion[] };

    const sys =
      "You suggest real-world venues/landmarks for sports meetups. Output STRICT JSON only.";
    const where = [data.city, data.country].filter(Boolean).join(", ");
    const user = [
      `User typed: "${data.q}".`,
      data.sportLabel ? `Sport: ${data.sportLabel}.` : "",
      where ? `Area: ${where}.` : "",
      `Return 4 plausible real venues, landmarks, parks, courts, halls, or neighbourhoods that match the typed text in that area. Each item: { "name": short specific place name, "hint": one short line with district/area to disambiguate (max 60 chars) }.`,
      `JSON shape: { "suggestions": [{ "name": "...", "hint": "..." }] }. No prose.`,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          // Cost guard: structured venue metadata. Unbounded output was the default
          // on every AI call in the app, so a runaway generation billed
          // for tokens nobody reads.
          max_tokens: 700,
          messages: [
            { role: "system", content: sys },
            { role: "user", content: user },
          ],
          response_format: { type: "json_object" },
        }),
      });
      if (!res.ok) {
        console.warn("[aiSuggestVenuesFn] non-ok", res.status);
        return { suggestions: [] as AiVenueSuggestion[] };
      }
      const json: any = await res.json();
      const content = json?.choices?.[0]?.message?.content;
      if (!content) return { suggestions: [] };
      let parsed: any;
      try {
        parsed = typeof content === "string" ? JSON.parse(content) : content;
      } catch {
        return { suggestions: [] };
      }
      const arr = Array.isArray(parsed?.suggestions) ? parsed.suggestions : [];
      const suggestions: AiVenueSuggestion[] = arr
        .map((s: any) => ({
          name: String(s?.name ?? "").slice(0, 80),
          hint: String(s?.hint ?? "").slice(0, 80),
        }))
        .filter((s: AiVenueSuggestion) => s.name.length >= 2)
        .slice(0, 4);
      return { suggestions };
    } catch (e) {
      console.warn("[aiSuggestVenuesFn] failed", e);
      return { suggestions: [] as AiVenueSuggestion[] };
    }
  });

/* ───── Single-shot geocoder for AI suggestions / custom strings ───── */

const GeocodeInput = z.object({
  q: z.string().min(1).max(160),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullish(),
});

export const geocodeQueryFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => GeocodeInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }) => {
    const photon = await searchPhoton({
      q: data.q,
      lat: data.lat,
      lng: data.lng,
      country: data.country,
      limit: 1,
    });
    if (photon[0]) return { result: photon[0] };
    const nom = await searchNominatim({
      q: data.q,
      lat: data.lat,
      lng: data.lng,
      country: data.country,
      limit: 1,
    });
    return { result: nom[0] ?? null };
  });

/* ───── Reverse geocode (Nominatim) ───── */

const ReverseInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export type ReverseGeocodeResult = {
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  area: string | null;
};

export const reverseGeocodeFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => ReverseInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }): Promise<{ result: ReverseGeocodeResult }> => {
    try {
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("lat", String(data.lat));
      url.searchParams.set("lon", String(data.lng));
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("zoom", "16");
      const res = await fetch(url.toString(), {
        headers: { "User-Agent": "ILWIR/1.0 (https://ilwir.app)", "Accept-Language": "en" },
      });
      if (!res.ok)
        return { result: { address: null, city: null, state: null, country: null, area: null } };
      const json: any = await res.json();
      const a = json?.address ?? {};
      const area =
        a.neighbourhood ||
        a.suburb ||
        a.quarter ||
        a.hamlet ||
        a.city_district ||
        a.district ||
        null;
      return {
        result: {
          address: json?.display_name ?? null,
          city: a.city || a.town || a.village || a.municipality || null,
          state: a.state || a.region || null,
          country: a.country_code ? String(a.country_code).toUpperCase() : null,
          area,
        },
      };
    } catch (e) {
      console.warn("[reverseGeocodeFn] failed", e);
      return { result: { address: null, city: null, state: null, country: null, area: null } };
    }
  });

/* ───── My venues / Favorites ───── */

export const listMyVenuesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: rows, error } = await supabase
      .from("venues")
      .select(`${VENUE_COLS},venue_sports(sports(slug))`)
      .eq("created_by", userId)
      .eq("source", "host")
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) {
      console.error("[listMyVenuesFn]", error);
      return { venues: [] as VenueRow[] };
    }
    return { venues: (rows as RawVenue[]).map(mapVenue) };
  });

export const listFavoriteVenuesFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: favRows, error: favErr } = await supabase
      .from("user_favorite_venues")
      .select("venue_id, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(30);
    if (favErr || !favRows || favRows.length === 0) {
      return { venues: [] as VenueRow[] };
    }
    const ids = favRows.map((r: any) => r.venue_id);
    const { data: vRows, error } = await supabase
      .from("venues")
      .select(`${VENUE_COLS},venue_sports(sports(slug))`)
      .in("id", ids);
    if (error || !vRows) return { venues: [] as VenueRow[] };
    const byId = new Map((vRows as RawVenue[]).map((v) => [v.id, mapVenue(v)]));
    const ordered: VenueRow[] = [];
    for (const id of ids) {
      const v = byId.get(id);
      if (v) ordered.push({ ...v, is_favorite: true });
    }
    return { venues: ordered };
  });

const ToggleFavInput = z.object({
  venueId: z.string().uuid(),
  favorite: z.boolean(),
});

export const toggleFavoriteVenueFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => ToggleFavInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    if (data.favorite) {
      const { error } = await supabase
        .from("user_favorite_venues")
        .upsert({ user_id: userId, venue_id: data.venueId }, { onConflict: "user_id,venue_id" });
      if (error) {
        console.error("[toggleFavoriteVenueFn] add", error);
        throw new Error("Could not save favourite");
      }
    } else {
      const { error } = await supabase
        .from("user_favorite_venues")
        .delete()
        .eq("user_id", userId)
        .eq("venue_id", data.venueId);
      if (error) {
        console.error("[toggleFavoriteVenueFn] remove", error);
        throw new Error("Could not remove favourite");
      }
    }
    return { ok: true, favorite: data.favorite };
  });

/* ───── Save host venue ───── */

const AddInput = z.object({
  name: z.string().min(2).max(120),
  nickname: z.string().max(60).optional().nullable(),
  address: z.string().max(240).optional().nullable(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  maps_link: z.string().url().max(500).optional().nullable(),
  city: z.string().max(80).optional().nullable(),
  state: z.string().max(80).optional().nullable(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional()
    .nullable(),
  sportId: z.string().uuid(),
  is_private: z.boolean().optional().default(false),
  photo_url: z.string().url().max(500).optional().nullable(),
  precision: z.enum(["exact", "approximate", "area"]).optional().default("exact"),
  area_label: z.string().max(80).optional().nullable(),
});

export const addHostVenueFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => AddInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    // Auto reverse-geocode when caller didn't pass city/country.
    let city = data.city ?? null;
    let state = data.state ?? null;
    let country = data.country ?? null;
    let area = data.area_label ?? null;
    if (!city || !country) {
      try {
        const url = new URL("https://nominatim.openstreetmap.org/reverse");
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("lat", String(data.lat));
        url.searchParams.set("lon", String(data.lng));
        url.searchParams.set("addressdetails", "1");
        url.searchParams.set("zoom", "16");
        const res = await fetch(url.toString(), {
          headers: { "User-Agent": "ILWIR/1.0 (https://ilwir.app)", "Accept-Language": "en" },
        });
        if (res.ok) {
          const j: any = await res.json();
          const a = j?.address ?? {};
          city = city || a.city || a.town || a.village || a.municipality || null;
          state = state || a.state || a.region || null;
          country = country || (a.country_code ? String(a.country_code).toUpperCase() : null);
          area = area || a.neighbourhood || a.suburb || a.quarter || a.district || null;
        }
      } catch {
        /* silent — coords are enough */
      }
    }

    const slugBase = (data.nickname || data.name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60);
    const slug = `${slugBase}-${Date.now().toString(36)}`;

    const insertRow: Record<string, unknown> = {
      name: data.name,
      nickname: data.nickname?.trim() || null,
      slug,
      address: data.address ?? null,
      city,
      state,
      lat: data.lat,
      lng: data.lng,
      maps_link: data.maps_link ?? null,
      source: "host",
      created_by: userId,
      popularity_score: 0,
      is_active: true,
      is_private: !!data.is_private,
      photo_url: data.photo_url ?? null,
      precision: data.precision ?? "exact",
      area_label: area,
    };
    if (country) insertRow.country = country;

    const { data: inserted, error } = await supabase
      .from("venues")
      .insert(insertRow)
      .select(VENUE_COLS)
      .single();

    if (error || !inserted) {
      console.error("[addHostVenueFn] insert venue", error);
      throw new Error("Could not save venue. Please try again.");
    }

    const { error: linkErr } = await supabase
      .from("venue_sports")
      .insert({ venue_id: inserted.id, sport_id: data.sportId });
    if (linkErr) {
      console.error("[addHostVenueFn] link sport", linkErr);
    }

    const { data: sport } = await supabase
      .from("sports")
      .select("slug")
      .eq("id", data.sportId)
      .maybeSingle();

    const venue: VenueRow = mapVenue({
      ...(inserted as any),
      venue_sports: sport?.slug ? [{ sports: { slug: sport.slug } }] : [],
    });

    return { venue };
  });

/* ───── Update / edit host venue ───── */

const UpdateInput = z.object({
  venueId: z.string().uuid(),
  nickname: z.string().max(60).optional().nullable(),
  name: z.string().min(2).max(120).optional(),
  area_label: z.string().max(80).optional().nullable(),
  is_private: z.boolean().optional(),
  photo_url: z.string().url().max(500).optional().nullable(),
  precision: z.enum(["exact", "approximate", "area"]).optional(),
});

export const updateHostVenueFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => UpdateInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const patch: Record<string, unknown> = {};
    if (data.nickname !== undefined) patch.nickname = data.nickname?.trim() || null;
    if (data.name !== undefined) patch.name = data.name.trim();
    if (data.area_label !== undefined) patch.area_label = data.area_label?.trim() || null;
    if (data.is_private !== undefined) patch.is_private = data.is_private;
    if (data.photo_url !== undefined) patch.photo_url = data.photo_url;
    if (data.precision !== undefined) patch.precision = data.precision;

    const { data: updated, error } = await supabase
      .from("venues")
      .update(patch)
      .eq("id", data.venueId)
      .eq("created_by", userId)
      .select(`${VENUE_COLS},venue_sports(sports(slug))`)
      .single();
    if (error || !updated) {
      console.error("[updateHostVenueFn]", error);
      throw new Error("Could not update venue");
    }
    return { venue: mapVenue(updated as RawVenue) };
  });

/* ───── Admin: toggle Featured / Verified flags (Phase 4) ───── */

const AdminFlagInput = z.object({
  venueId: z.string().uuid(),
  featured: z.boolean().optional(),
  verified: z.boolean().optional(),
});

export const setVenueAdminFlagsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => AdminFlagInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;

    // Single atomic RPC: admin re-check + row lock + venue update + audit
    // insert all commit or roll back together inside one DB transaction.
    // Actor is resolved server-side from auth.uid() — never trusted from input.
    const { data: result, error } = await supabase.rpc("update_venue_admin_flags_with_audit", {
      p_venue_id: data.venueId,
      p_featured: typeof data.featured === "boolean" ? data.featured : null,
      p_verified: typeof data.verified === "boolean" ? data.verified : null,
    });

    if (error) {
      console.error("[setVenueAdminFlagsFn] rpc", error);
      if ((error as any).code === "42501") {
        throw new Error("Forbidden: admin role required");
      }
      if ((error as any).code === "P0002") {
        throw new Error("Venue not found");
      }
      throw new Error("Could not update venue flags");
    }

    const r = (result ?? {}) as {
      changed?: boolean;
      before?: { featured: boolean; verified: boolean };
      after?: { featured: boolean; verified: boolean };
    };
    return {
      ok: true,
      changed: !!r.changed,
      venueId: data.venueId,
      before: r.before ?? { featured: false, verified: false },
      after: r.after ?? r.before ?? { featured: false, verified: false },
    };
  });

/* ───── Admin: list venues with signals + flags (Phase 4 UI) ───── */

const AdminListInput = z.object({
  q: z.string().max(120).optional().default(""),
  country: z.string().max(8).nullish(),
  filter: z.enum(["all", "featured", "verified", "unverified"]).optional().default("all"),
  limit: z.number().int().min(1).max(200).optional().default(100),
});

async function assertAdmin(supabase: any, userId: string) {
  const { data: isAdmin, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || !isAdmin) throw new Error("Forbidden: admin role required");
}

export const listAdminVenuesFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => AdminListInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    let q = supabase
      .from("venues")
      .select(
        "id,name,slug,city,country,ecosystem,featured,verified,is_active,source,popularity_score",
      )
      .order("featured", { ascending: false })
      .order("popularity_score", { ascending: false })
      .limit(data.limit);

    if (data.q) {
      const term = data.q.trim();
      if (term.length) q = q.ilike("name", `%${term}%`);
    }
    if (data.country) q = q.eq("country", data.country.toLowerCase());
    if (data.filter === "featured") q = q.eq("featured", true);
    if (data.filter === "verified") q = q.eq("verified", true);
    if (data.filter === "unverified") q = q.eq("verified", false);

    const { data: rows, error } = await q;
    if (error) {
      console.error("[listAdminVenuesFn]", error);
      throw new Error("Could not load venues");
    }

    const ids = (rows ?? []).map((r: any) => r.id);
    const signals: Record<string, any> = {};
    if (ids.length) {
      const { data: sig } = await supabase
        .from("venue_signals")
        .select(
          "venue_id,trending_score,popular_score,favorites_count,sessions_count,sessions_30d,updated_at",
        )
        .in("venue_id", ids);
      for (const r of (sig ?? []) as any[]) signals[r.venue_id] = r;
    }
    return { venues: rows ?? [], signals };
  });

/* ───── Admin: trigger venue_signals refresh on demand ───── */

export const refreshVenueSignalsFn = createServerFn({ method: "POST" })
  .inputValidator(() => ({}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    // Service role: `refresh_venue_signals` is in the service-role-only grant
    // list from migration 20260704045941, so the caller's own client gets
    // "permission denied for function refresh_venue_signals" and the admin
    // Venue Signals refresh button does nothing. Admin is asserted above.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("refresh_venue_signals");
    if (error) {
      console.error("[refreshVenueSignalsFn]", error);
      throw new Error(error.message ?? "Refresh failed");
    }
    const { data: lastRun } = await supabase
      .from("venue_signals_runs")
      .select("id,started_at,finished_at,rows_upserted,error")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return { rowsUpserted: data ?? 0, lastRun };
  });

/* ───── Admin: list venue_signals_runs history ───── */

const RunsListInput = z.object({
  limit: z.number().int().min(1).max(200).optional().default(50),
  status: z.enum(["all", "success", "failure", "skipped", "running"]).optional().default("all"),
});

export const listVenueSignalsRunsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => RunsListInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    let q = supabase
      .from("venue_signals_runs")
      .select("id,started_at,finished_at,rows_upserted,status,triggered_by,duration_ms,error")
      .order("started_at", { ascending: false })
      .limit(data.limit);
    if (data.status !== "all") q = q.eq("status", data.status);
    const { data: rows, error } = await q;
    if (error) {
      console.error("[listVenueSignalsRunsFn]", error);
      throw new Error("Could not load runs");
    }
    return { runs: rows ?? [] };
  });

/* ───── Admin: preview rerank (no writes) for a filter scope ───── */

const PreviewRerankInput = z.object({
  ecosystem: z.string().max(20).nullish(),
  country: z.string().max(8).nullish(),
  limit: z.number().int().min(1).max(100).optional().default(30),
});

type RerankRow = {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  ecosystem: string | null;
  featured: boolean;
  verified: boolean;
  popularity_score: number;
  trending_score: number;
};

export const previewVenueRerankFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => PreviewRerankInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    let q = supabase
      .from("venues")
      .select("id,name,city,country,ecosystem,featured,verified,popularity_score,is_active")
      .eq("is_active", true)
      .limit(500);
    if (data.ecosystem) q = q.eq("ecosystem", data.ecosystem);
    if (data.country) q = q.eq("country", data.country.toLowerCase());

    const { data: venues, error } = await q;
    if (error) {
      console.error("[previewVenueRerankFn]", error);
      throw new Error("Could not load venues for preview");
    }

    const ids = (venues ?? []).map((v: any) => v.id);
    const signals: Record<string, { trending_score: number }> = {};
    if (ids.length) {
      const { data: sig } = await supabase
        .from("venue_signals")
        .select("venue_id,trending_score")
        .in("venue_id", ids);
      for (const r of (sig ?? []) as any[]) signals[r.venue_id] = r;
    }

    const enriched: RerankRow[] = (venues ?? []).map((v: any) => ({
      id: v.id,
      name: v.name,
      city: v.city,
      country: v.country,
      ecosystem: v.ecosystem,
      featured: !!v.featured,
      verified: !!v.verified,
      popularity_score: v.popularity_score ?? 0,
      trending_score: signals[v.id]?.trending_score ?? 0,
    }));

    const current = [...enriched].sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return b.popularity_score - a.popularity_score;
    });

    const proposed = [...enriched].sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      if (b.trending_score !== a.trending_score) return b.trending_score - a.trending_score;
      return b.popularity_score - a.popularity_score;
    });

    const currentTop = current.slice(0, data.limit);
    const proposedTop = proposed.slice(0, data.limit);
    const currentRankById = new Map(currentTop.map((v, i) => [v.id, i + 1]));

    const diff = proposedTop.map((v, i) => {
      const prev = currentRankById.get(v.id);
      return {
        ...v,
        proposedRank: i + 1,
        currentRank: prev ?? null,
        delta: prev == null ? null : prev - (i + 1),
      };
    });

    const movedCount = diff.filter((d) => d.delta != null && d.delta !== 0).length;
    const enteredCount = diff.filter((d) => d.currentRank == null).length;

    return {
      scope: { ecosystem: data.ecosystem ?? null, country: data.country ?? null },
      totalCandidates: enriched.length,
      diff,
      summary: { movedCount, enteredCount, sampleSize: diff.length },
    };
  });

/* ───── Admin: list notification delivery log (email/webhook alerts) ───── */

const AlertsListInput = z.object({
  limit: z.number().int().min(1).max(200).optional().default(50),
  alertType: z.string().max(64).optional().default("venue_signals_failure"),
});

export const listVenueSignalsAlertsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => AlertsListInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data: rows, error } = await supabase
      .from("admin_email_alerts")
      .select(
        "id,alert_type,severity,message,failure_count,window_minutes,sample,acknowledged_at,acknowledged_by,created_at",
      )
      .eq("alert_type", data.alertType)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) {
      console.error("[listVenueSignalsAlertsFn]", error);
      throw new Error("Could not load alerts");
    }
    return { alerts: rows ?? [] };
  });

/* ───── Admin: global venue coverage audit ─────
 *
 * Returns ecosystem → country → state → city venue counts AND the explicit
 * empty-state lists (countries-with-zero, cities-with-zero) for the selected
 * target market. The target market = union of country_sports rows ∪
 * countries that already have at least one venue, so the audit always
 * tells the seeding team where the holes are.
 */

const CoverageInput = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/i)
    .nullish(),
  ecosystem: z.string().max(64).nullish(),
  sportSlug: z.string().max(64).nullish(),
});

export type VenueCoverageCity = {
  ecosystem: string | null;
  country: string;
  state: string | null;
  city: string | null;
  venue_count: number;
};

export type VenueCoverageReport = {
  generated_at: string;
  filters: { country: string | null; ecosystem: string | null; sportSlug: string | null };
  totals: {
    venues: number;
    cities_covered: number;
    countries_covered: number;
    countries_in_target_market: number;
    countries_with_zero_coverage: number;
    cities_with_zero_coverage: number;
  };
  rows: VenueCoverageCity[];
  empty_countries: Array<{ country: string; name: string | null; ecosystem: string | null }>;
  empty_cities: Array<{ country: string; city: string; ecosystem: string | null }>;
};

export const getVenueCoverageAuditFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => CoverageInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }): Promise<VenueCoverageReport> => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);

    const country = data.country ? data.country.toLowerCase() : null;
    const ecosystem = data.ecosystem ?? null;

    let q = supabase
      .from("venues")
      .select("id,ecosystem,country,state,city")
      .eq("is_active", true)
      .limit(10_000);
    if (country) q = q.eq("country", country);
    if (ecosystem) q = q.eq("ecosystem", ecosystem);

    if (data.sportSlug) {
      const { data: sportRow } = await supabase
        .from("sports")
        .select("id")
        .eq("slug", data.sportSlug)
        .maybeSingle();
      const sportId = (sportRow as any)?.id;
      if (sportId) {
        const { data: vs } = await supabase
          .from("venue_sports")
          .select("venue_id")
          .eq("sport_id", sportId)
          .limit(10_000);
        const ids = (vs ?? []).map((r: any) => r.venue_id);
        if (!ids.length) {
          q = supabase
            .from("venues")
            .select("id,ecosystem,country,state,city")
            .eq("id", "00000000-0000-0000-0000-000000000000");
        } else {
          q = q.in("id", ids);
        }
      }
    }

    const { data: venueRows, error } = await q;
    if (error) {
      console.error("[getVenueCoverageAuditFn] venues", error);
      throw new Error("Could not load venues for coverage audit");
    }

    const cityBucket = new Map<string, VenueCoverageCity>();
    for (const v of (venueRows ?? []) as any[]) {
      const eco = (v.ecosystem ?? null) as string | null;
      const c = (v.country ?? "").toString().toLowerCase() || "unknown";
      const st = (v.state ?? null) as string | null;
      const city = (v.city ?? null) as string | null;
      const key = `${eco ?? ""}|${c}|${st ?? ""}|${city ?? ""}`;
      const cur = cityBucket.get(key);
      if (cur) cur.venue_count += 1;
      else cityBucket.set(key, { ecosystem: eco, country: c, state: st, city, venue_count: 1 });
    }
    const rows = [...cityBucket.values()].sort((a, b) => {
      if (a.country !== b.country) return a.country.localeCompare(b.country);
      return b.venue_count - a.venue_count;
    });

    const coveredCountries = new Set(rows.map((r) => r.country));
    const coveredCities = new Set(
      rows.filter((r) => r.city).map((r) => `${r.country}|${(r.city as string).toLowerCase()}`),
    );

    const { data: targets } = await supabase
      .from("country_sports")
      .select("country,name,default_city")
      .limit(500);

    const targetCountries = new Map<string, { name: string | null }>();
    for (const r of (targets ?? []) as any[]) {
      const code = String(r.country ?? "").toLowerCase();
      if (code) targetCountries.set(code, { name: r.name ?? null });
    }
    for (const c of coveredCountries) {
      if (!targetCountries.has(c)) targetCountries.set(c, { name: null });
    }
    if (country && !targetCountries.has(country)) targetCountries.set(country, { name: null });

    const empty_countries = [...targetCountries.entries()]
      .filter(([code]) => !coveredCountries.has(code))
      .map(([code, meta]) => ({ country: code, name: meta.name, ecosystem: null }));

    const empty_cities: Array<{ country: string; city: string; ecosystem: string | null }> = [];
    for (const r of (targets ?? []) as any[]) {
      const code = String(r.country ?? "").toLowerCase();
      const city = (r.default_city ?? "").toString().trim();
      if (!code || !city) continue;
      const k = `${code}|${city.toLowerCase()}`;
      if (!coveredCities.has(k)) empty_cities.push({ country: code, city, ecosystem: null });
    }

    return {
      generated_at: new Date().toISOString(),
      filters: { country, ecosystem, sportSlug: data.sportSlug ?? null },
      totals: {
        venues: (venueRows ?? []).length,
        cities_covered: coveredCities.size,
        countries_covered: coveredCountries.size,
        countries_in_target_market: targetCountries.size,
        countries_with_zero_coverage: empty_countries.length,
        cities_with_zero_coverage: empty_cities.length,
      },
      rows,
      empty_countries,
      empty_cities,
    };
  });

/* ───── Admin: coverage report history + seeding run progress ───── */

export type CoverageReportRow = {
  id: string;
  kind: string;
  status: string;
  filters: any;
  totals: any;
  error: string | null;
  generated_at: string;
  created_at: string;
};

export const listCoverageReportsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ limit: z.number().int().min(1).max(200).default(50) }).parse(d ?? {}),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }): Promise<{ reports: CoverageReportRow[] }> => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    const { data: rows, error } = await supabase
      .from("coverage_reports" as any)
      .select("id,kind,status,filters,totals,error,generated_at,created_at")
      .order("generated_at", { ascending: false })
      .limit(data.limit);
    if (error) {
      console.error("[listCoverageReportsFn]", error);
      throw new Error("Could not load coverage reports");
    }
    return { reports: (rows ?? []) as any };
  });

export type SeedingRunRow = {
  id: string;
  ecosystem: string | null;
  country: string | null;
  sport_slug: string | null;
  status: string;
  queued_at: string;
  started_at: string | null;
  finished_at: string | null;
  venues_added: number;
  error: string | null;
  report_id: string | null;
};

export const listSeedingRunsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.enum(["all", "queued", "running", "completed", "failed"]).default("all"),
        limit: z.number().int().min(1).max(200).default(100),
      })
      .parse(d ?? {}),
  )
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }): Promise<{ runs: SeedingRunRow[] }> => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    let q = supabase
      .from("venue_seeding_runs" as any)
      .select(
        "id,ecosystem,country,sport_slug,status,queued_at,started_at,finished_at,venues_added,error,report_id",
      )
      .order("queued_at", { ascending: false })
      .limit(data.limit);
    if (data.status !== "all") q = q.eq("status", data.status);
    const { data: rows, error } = await q;
    if (error) {
      console.error("[listSeedingRunsFn]", error);
      throw new Error("Could not load seeding runs");
    }
    return { runs: (rows ?? []) as any };
  });

/* ───── Public: Venue profile by slug (badge + social + upcoming sessions) ───── */

const VenueProfileInput = z.object({ slug: z.string().min(1).max(120) });

export type VenueProfileSession = {
  id: string;
  title: string;
  start_at: string;
  end_at: string | null;
  capacity: number | null;
  joined_count: number;
  sport_slug: string | null;
};

export type VenueProfileResult = {
  venue: VenueRow | null;
  signals: {
    session_count: number;
    favorite_count: number;
    recent_session_count: number;
    repeat_host_count: number;
    popularity_score: number;
  } | null;
  upcoming: VenueProfileSession[];
  past_count: number;
};

export const getVenueProfileBySlugFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => VenueProfileInput.parse(d))
  .handler(async ({ data }): Promise<VenueProfileResult> => {
    // Public endpoint — anon client so unauthenticated visitors can land on
    // /venues/$slug from social shares. RLS still applies to row visibility.
    const { supabase } = await import("@/integrations/supabase/client");
    const { data: row, error } = await supabase
      .from("venues")
      .select(`${VENUE_COLS},venue_sports(sports(slug))`)
      .eq("slug", data.slug)
      .eq("is_active", true)
      .maybeSingle();
    if (error) {
      console.error("[getVenueProfileBySlugFn]", error);
      return { venue: null, signals: null, upcoming: [], past_count: 0 };
    }
    if (!row) return { venue: null, signals: null, upcoming: [], past_count: 0 };
    const venue = mapVenue(row as RawVenue);

    let signals: VenueProfileResult["signals"] = null;
    try {
      const { data: cnts } = await supabase.rpc("get_venue_activity_counts", {
        _venue_ids: [venue.id],
      } as any);

      const r = (cnts ?? [])[0] as any;
      if (r) {
        signals = {
          session_count: Number(r.session_count ?? 0),
          favorite_count: Number(r.favorite_count ?? 0),
          recent_session_count: Number(r.recent_session_count ?? 0),
          repeat_host_count: Number(r.repeat_host_count ?? 0),
          popularity_score: venue.popularity_score ?? 0,
        };
      }
    } catch (e) {
      console.warn("[getVenueProfileBySlugFn] activity counts failed", e);
    }

    const nowIso = new Date().toISOString();
    const { data: sessRows } = await supabase
      .from("sessions")
      .select("id,title,start_at,end_at,capacity,sport_id,sports(slug)")
      .eq("venue_id", venue.id)
      // Upcoming means upcoming: a cancelled session is not a future game.
      .neq("status", "cancelled")
      .gte("start_at", nowIso)
      .order("start_at", { ascending: true })
      .limit(12);

    const upcomingIds = (sessRows ?? []).map((s: any) => s.id);
    const joinedBy: Record<string, number> = {};
    if (upcomingIds.length) {
      const { data: parts } = await supabase
        .from("session_participants")
        .select("session_id,status")
        .in("session_id", upcomingIds)
        .in("status", ["joined", "attended"]);
      for (const p of (parts ?? []) as any[]) {
        joinedBy[p.session_id] = (joinedBy[p.session_id] ?? 0) + 1;
      }
    }

    const upcoming: VenueProfileSession[] = (sessRows ?? []).map((s: any) => ({
      id: s.id,
      title: s.title,
      start_at: s.start_at,
      end_at: s.end_at ?? null,
      capacity: s.capacity ?? null,
      joined_count: joinedBy[s.id] ?? 0,
      sport_slug: s.sports?.slug ?? null,
    }));

    const { count: pastCount } = await supabase
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .eq("venue_id", venue.id)
      .lt("start_at", nowIso);

    return { venue, signals, upcoming, past_count: Number(pastCount ?? 0) };
  });

/* ───── Spatial nearby-venues discovery (RPC + 60s edge cache) ──────────── */

const NearbyInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radius_km: z.number().min(1).max(200).optional().default(25),
});

export type NearbyVenueSession = {
  id: string;
  title: string;
  sport_id: string | null;
  start_at: string;
  capacity: number;
  fee_cents: number;
};

export type NearbyVenueWithSessions = {
  venue_id: string;
  name: string;
  slug: string;
  address: string | null;
  city: string | null;
  lat: number;
  lng: number;
  indoor: boolean;
  image_url: string | null;
  popularity_score: number;
  distance_km: number;
  upcoming_session_count: number;
  next_session_at: string | null;
  sessions: NearbyVenueSession[];
};

/**
 * getNearbyVenuesWithSessions — bounding-box RPC with exact haversine
 * distance, upcoming public sessions grouped per venue.
 *
 * Cache contract mirrors the sessions edge cache: the payload is ANONYMOUS
 * (venue + public session cards only, zero user data), keyed by rounded
 * coordinates (~1.1 km grid) so crawler/user bursts share entries. The RPC
 * itself is a single indexed query — cache is a thundering-herd shield,
 * never a correctness dependency.
 */
export const getNearbyVenuesWithSessions = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => NearbyInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;

    // ~0.01° ≈ 1.1 km grid — same bucket for nearby requests without
    // meaningfully shifting results at discovery zoom levels.
    const grid = (n: number) => Math.round(n * 100) / 100;
    const filters = { lat: grid(data.lat), lng: grid(data.lng), r: data.radius_km };

    try {
      const { getFromEdgeCache, putInEdgeCache, EDGE_TAGS } = await import("@/lib/edge-cache");
      const cached = getFromEdgeCache<NearbyVenueWithSessions[]>(EDGE_TAGS.VENUES, filters);
      if (cached) return { venues: cached, cached: true };

      const { data: rows, error } = await supabase.rpc(
        "get_nearby_venues_with_sessions" as never,
        {
          p_lat: data.lat,
          p_lng: data.lng,
          p_radius_km: data.radius_km,
        } as never,
      );
      if (error) throw new Error(error.message);

      const venues = ((rows ?? []) as any[]).map((r) => ({
        venue_id: String(r.venue_id),
        name: String(r.name ?? ""),
        slug: String(r.slug ?? ""),
        address: (r.address as string) ?? null,
        city: (r.city as string) ?? null,
        lat: Number(r.lat),
        lng: Number(r.lng),
        indoor: !!r.indoor,
        image_url: (r.image_url as string) ?? null,
        popularity_score: Number(r.popularity_score ?? 0),
        distance_km: Number(r.distance_km ?? 0),
        upcoming_session_count: Number(r.upcoming_session_count ?? 0),
        next_session_at: (r.next_session_at as string) ?? null,
        sessions: (r.sessions ?? []) as NearbyVenueSession[],
      }));

      putInEdgeCache(EDGE_TAGS.VENUES, filters, venues, [EDGE_TAGS.VENUES]);
      return { venues, cached: false };
    } catch (e: any) {
      console.error("[getNearbyVenuesWithSessions]", e?.message);
      return { venues: [] as NearbyVenueWithSessions[], cached: false, error: "SPATIAL_RPC_FAILED" };
    }
  });
