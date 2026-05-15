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
    let query = supabase
      .from("venues")
      .select(
        "id,name,slug,address,city,state,lat,lng,indoor,popularity_score,image_url,source,venue_sports!inner(sports!inner(slug))",
      )
      .eq("is_active", true);

    if (data.sportId) {
      query = query.eq("venue_sports.sport_id", data.sportId);
    } else {
      // Drop the !inner so venues without sport mappings still surface.
      query = supabase
        .from("venues")
        .select(
          "id,name,slug,address,city,state,lat,lng,indoor,popularity_score,image_url,source,venue_sports(sports(slug))",
        )
        .eq("is_active", true);
    }

    const { data: rows, error } = await query.limit(200);
    if (error) {
      console.error("[searchVenuesFn] db error", error);
      return { venues: [] as VenueRow[] };
    }

    let mapped = (rows as RawVenue[]).map(mapVenue);
    if (data.q) mapped = searchVenues(mapped, data.q);
    const geo =
      typeof data.lat === "number" && typeof data.lng === "number"
        ? { lat: data.lat, lng: data.lng }
        : null;
    const ranked = rankVenues(mapped, geo).slice(0, data.limit);
    return { venues: ranked };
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
