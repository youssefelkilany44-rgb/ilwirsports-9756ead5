import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { rankVenues, searchVenues, type VenueRow } from "@/lib/venues-utils";

const SearchInput = z.object({
  sportId: z.string().uuid().nullish(),
  q: z.string().max(120).optional().default(""),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
  country: z.string().regex(/^[A-Z]{2}$/).nullish(),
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
  lat: number | null;
  lng: number | null;
  indoor: boolean;
  popularity_score: number;
  image_url: string | null;
  source: "seed" | "host";
  venue_sports: { sports: { slug: string } | null }[] | null;
};

function mapVenue(v: RawVenue): VenueRow {
  return {
    id: v.id,
    name: v.name,
    slug: v.slug,
    address: v.address,
    city: v.city,
    state: v.state,
    lat: v.lat,
    lng: v.lng,
    indoor: v.indoor,
    popularity_score: v.popularity_score ?? 0,
    image_url: v.image_url,
    source: v.source,
    sport_slugs: (v.venue_sports ?? [])
      .map((vs) => vs.sports?.slug)
      .filter((s): s is string => !!s),
  };
}

export const searchVenuesFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SearchInput.parse(d ?? {}))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase } = context as any;

    // Strict sport-aware filtering at DB layer when sportId provided.
    const baseSelect = data.sportId
      ? "id,name,slug,address,city,state,lat,lng,indoor,popularity_score,image_url,source,venue_sports!inner(sports!inner(slug))"
      : "id,name,slug,address,city,state,lat,lng,indoor,popularity_score,image_url,source,venue_sports(sports(slug))";

    let query = supabase
      .from("venues")
      .select(baseSelect)
      .eq("is_active", true);

    if (data.sportId) query = query.eq("venue_sports.sport_id", data.sportId);
    // Region-scoped filtering: prefer venues in the user's country.
    if (data.country) query = query.eq("country", data.country);

    let { data: rows, error } = await query.limit(200);
    if (error) {
      console.error("[searchVenuesFn] db error", error);
      return {
        venues: [] as VenueRow[],
        meta: {
          regionFallback: false,
          requestedCountry: data.country ?? null,
          requestedCity: data.city ?? null,
          sportId: data.sportId ?? null,
          primaryCount: 0,
          fallbackCount: 0,
        },
      };
    }

    const primaryCount = rows?.length ?? 0;
    let regionFallback = false;
    let fallbackCount = 0;

    // Country fallback: if no venues exist in the user's country yet, drop
    // the country filter so the picker is never empty.
    if (data.country && primaryCount === 0) {
      let fb = supabase.from("venues").select(baseSelect).eq("is_active", true);
      if (data.sportId) fb = fb.eq("venue_sports.sport_id", data.sportId);
      const { data: fbRows } = await fb.limit(200);
      rows = fbRows ?? [];
      regionFallback = true;
      fallbackCount = rows.length;
    }

    let mapped = (rows as RawVenue[]).map(mapVenue);
    if (data.q) mapped = searchVenues(mapped, data.q);
    const geo =
      typeof data.lat === "number" && typeof data.lng === "number"
        ? { lat: data.lat, lng: data.lng }
        : null;
    let ranked = rankVenues(mapped, geo);
    // City boost: when no GPS, push exact-city matches to the top.
    if (!geo && data.city) {
      const c = data.city.toLowerCase();
      ranked = ranked.sort((a, b) => {
        const ac = (a.city ?? "").toLowerCase() === c ? 1 : 0;
        const bc = (b.city ?? "").toLowerCase() === c ? 1 : 0;
        return bc - ac;
      });
    }
    return {
      venues: ranked.slice(0, data.limit),
      meta: {
        regionFallback,
        requestedCountry: data.country ?? null,
        requestedCity: data.city ?? null,
        sportId: data.sportId ?? null,
        primaryCount,
        fallbackCount,
      },
    };
  });

/* ───── Web (Nominatim) search for venues not in our DB ───── */

const WebSearchInput = z.object({
  q: z.string().min(2).max(120),
  lat: z.number().nullish(),
  lng: z.number().nullish(),
  country: z.string().regex(/^[A-Z]{2}$/).nullish(),
  limit: z.number().int().min(1).max(10).optional().default(8),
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
};

export const searchWebVenuesFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => WebSearchInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }) => {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", data.q);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", String(data.limit));
    if (data.country) url.searchParams.set("countrycodes", data.country.toLowerCase());
    // Bias around user location if available
    if (typeof data.lat === "number" && typeof data.lng === "number") {
      const d = 0.5; // ~50km box
      url.searchParams.set(
        "viewbox",
        `${data.lng - d},${data.lat + d},${data.lng + d},${data.lat - d}`,
      );
      url.searchParams.set("bounded", "0");
    }

    let raw: any[] = [];
    try {
      const res = await fetch(url.toString(), {
        headers: {
          "User-Agent": "ILWIR/1.0 (https://ilwir.app)",
          "Accept-Language": "en",
        },
      });
      if (!res.ok) {
        console.warn("[searchWebVenuesFn] non-ok", res.status);
        return { results: [] as WebVenueResult[] };
      }
      raw = await res.json();
    } catch (e) {
      console.warn("[searchWebVenuesFn] fetch failed", e);
      return { results: [] as WebVenueResult[] };
    }

    const results: WebVenueResult[] = (Array.isArray(raw) ? raw : [])
      .map((r: any) => {
        const lat = Number(r.lat);
        const lng = Number(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const a = r.address ?? {};
        const name: string =
          r.namedetails?.name ||
          r.name ||
          (r.display_name ? String(r.display_name).split(",")[0] : "Unnamed");
        const city =
          a.city || a.town || a.village || a.suburb || a.municipality || null;
        const addressParts = [a.road, a.house_number, a.neighbourhood, a.suburb]
          .filter(Boolean)
          .join(" ");
        return {
          place_id: String(r.place_id ?? `${lat},${lng}`),
          name: String(name).slice(0, 120),
          address: addressParts || r.display_name || null,
          city,
          state: a.state || a.region || null,
          country: a.country_code ? String(a.country_code).toUpperCase() : null,
          lat,
          lng,
          category: r.category || r.type || null,
        } as WebVenueResult;
      })
      .filter((x): x is WebVenueResult => x !== null);

    return { results };
  });

const AddInput = z.object({
  name: z.string().min(2).max(120),
  address: z.string().max(240).optional().nullable(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  maps_link: z.string().url().max(500).optional().nullable(),
  city: z.string().max(80).optional().nullable(),
  state: z.string().max(80).optional().nullable(),
  sportId: z.string().uuid(),
});

export const addHostVenueFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => AddInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;

    const slugBase = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60);
    const slug = `${slugBase}-${Date.now().toString(36)}`;

    const { data: inserted, error } = await supabase
      .from("venues")
      .insert({
        name: data.name,
        slug,
        address: data.address ?? null,
        city: data.city ?? null,
        state: data.state ?? null,
        lat: data.lat,
        lng: data.lng,
        maps_link: data.maps_link ?? null,
        source: "host",
        created_by: userId,
        popularity_score: 0,
        is_active: true,
      })
      .select("id,name,slug,address,city,state,lat,lng,indoor,popularity_score,image_url,source")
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

    const venue: VenueRow = {
      ...inserted,
      sport_slugs: [],
    };

    // Re-fetch sport slug for the response so the row is immediately usable.
    const { data: sport } = await supabase
      .from("sports")
      .select("slug")
      .eq("id", data.sportId)
      .maybeSingle();
    if (sport?.slug) venue.sport_slugs = [sport.slug];

    return { venue };
  });
