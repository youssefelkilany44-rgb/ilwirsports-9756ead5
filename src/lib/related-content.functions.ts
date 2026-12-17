/**
 * Related-content server fn — drives the <RelatedContent /> block on
 * public session / club / article pages. Returns up to ~6 items per
 * bucket: related sessions, related clubs, related sports hubs and
 * nearby content. Filtering: same sport + city when known; falls
 * back to recency. Pure read; no auth.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { excludesNonIndexableSessionArticles } from "@/lib/session-article/visibility";
import { isServedSportCityHref } from "@/lib/served-sport-city";
import { SPORTS, sportHubPath, sportCityPath, getSport } from "@/lib/seo-taxonomy";

const Input = z.object({
  type: z.enum(["session", "club", "article"]),
  id: z.string().min(1),
});

export interface RelatedItem {
  href: string;
  label: string;
  meta?: string;
}

export interface RelatedContentPayload {
  relatedSessions: RelatedItem[];
  relatedClubs: RelatedItem[];
  relatedSports: RelatedItem[];
  nearby: RelatedItem[];
  relatedArticles: RelatedItem[];
}

const SPORT_HUB_PATHS: Record<string, string> = Object.fromEntries(
  SPORTS.map((s) => [s.slug, sportHubPath(s.slug, "my") ?? `/${s.slug}-malaysia`]),
);

function hubsFor(
  sportName: string | null | undefined,
  city: string | null | undefined,
): RelatedItem[] {
  const items: RelatedItem[] = [];
  const sportKey = (sportName ?? "").toLowerCase().replace(/\s+/g, "-");
  const sportDef = getSport(sportKey);
  if (sportDef) {
    const hub = sportHubPath(sportDef.slug, "my");
    if (hub && isServedSportCityHref(hub))
      items.push({ href: hub, label: `${sportDef.name} in Malaysia`, meta: "Hub" });
    if (city) {
      const cityHub = sportCityPath(sportDef.slug, city, "my");
      if (cityHub && isServedSportCityHref(cityHub))
        items.push({ href: cityHub, label: `${sportDef.name} in ${city}`, meta: "City" });
    }
  }
  if (items.length === 0) {
    items.push({ href: "/discover", label: "Discover all sports", meta: "Browse" });
  }
  return items.slice(0, 6);
}

async function fetchRelatedArticles(opts: {
  sportSlug?: string | null;
  city?: string | null;
  excludeId?: string;
}): Promise<RelatedItem[]> {
  let q = supabaseAdmin
    .from("articles")
    .select("id, slug, title, excerpt, sport_slug, city, published_at")
    .eq("status", "published")
    .or(excludesNonIndexableSessionArticles)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(6);
  if (opts.sportSlug) q = q.eq("sport_slug", opts.sportSlug);
  if (opts.city) q = q.eq("city", opts.city);
  if (opts.excludeId) q = q.neq("id", opts.excludeId);
  const { data } = await q;
  return (data ?? []).map((a) => ({
    href: `/blog/${a.slug}`,
    label: a.title,
    meta: a.sport_slug ?? undefined,
  }));
}

async function contextForSession(id: string) {
  const { data } = await supabaseAdmin
    .from("sessions")
    .select("id, sport_id, city, lat, lng")
    .eq("id", id)
    // This runs for anyone with a session id. Suggestions built from a private
    // session would give away its sport and city, so only a public one seeds them.
    .eq("visibility", "public")
    .maybeSingle();
  if (!data) return null;
  let sportName: string | null = null;
  if (data.sport_id) {
    const r = await supabaseAdmin
      .from("sports")
      .select("name")
      .eq("id", data.sport_id)
      .maybeSingle();
    sportName = (r.data?.name as string | null) ?? null;
  }
  return { sportId: data.sport_id as string | null, sportName, city: data.city as string | null };
}

async function contextForClub(idOrSlug: string) {
  const looksUuid = /^[0-9a-f-]{36}$/.test(idOrSlug);
  const q = supabaseAdmin
    .from("clubs")
    .select("id, slug, sport_id, city, region")
    .eq("is_public", true);
  const { data } = looksUuid
    ? await q.eq("id", idOrSlug).maybeSingle()
    : await q.eq("slug", idOrSlug).maybeSingle();
  if (!data) return null;
  let sportName: string | null = null;
  if (data.sport_id) {
    const r = await supabaseAdmin
      .from("sports")
      .select("name")
      .eq("id", data.sport_id)
      .maybeSingle();
    sportName = (r.data?.name as string | null) ?? null;
  }
  return {
    clubId: data.id as string,
    sportId: data.sport_id as string | null,
    sportName,
    city: (data.city ?? data.region) as string | null,
  };
}

async function fetchRelatedSessions(opts: {
  sportId: string | null;
  city: string | null;
  excludeId?: string;
}): Promise<RelatedItem[]> {
  let q = supabaseAdmin
    .from("sessions")
    .select("id, slug, title, start_at, city, venue_name")
    .eq("visibility", "public")
    .eq("status", "scheduled")
    .gte("start_at", new Date().toISOString())
    .order("start_at", { ascending: true })
    .limit(6);
  if (opts.sportId) q = q.eq("sport_id", opts.sportId);
  if (opts.city) q = q.eq("city", opts.city);
  if (opts.excludeId) q = q.neq("id", opts.excludeId);
  const { data } = await q;
  return (data ?? []).map((s) => ({
    href: s.slug ? `/session/${s.slug}` : `/sessions/${s.id}`,
    label: s.title,
    meta: s.venue_name ?? s.city ?? undefined,
  }));
}

async function fetchRelatedClubs(opts: {
  sportId: string | null;
  city: string | null;
  excludeId?: string;
}): Promise<RelatedItem[]> {
  let q = supabaseAdmin
    .from("clubs")
    .select("id, slug, name, city, region, member_count")
    .eq("is_public", true)
    .order("member_count", { ascending: false })
    .limit(6);
  if (opts.sportId) q = q.eq("sport_id", opts.sportId);
  if (opts.city) {
    // city comes from a club's own region text. Quote it so commas, dots and
    // brackets in that text stay a value and cannot add conditions to the filter.
    const quoted = `"${opts.city.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    q = q.or(`city.eq.${quoted},region.eq.${quoted}`);
  }
  if (opts.excludeId) q = q.neq("id", opts.excludeId);
  const { data } = await q;
  return (data ?? []).map((c) => ({
    href: `/club/${c.slug}`,
    label: c.name,
    meta: c.city ?? c.region ?? undefined,
  }));
}

export const getRelatedContent = createServerFn({ method: "GET" })
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data }): Promise<RelatedContentPayload> => {
    if (data.type === "session") {
      const ctx = await contextForSession(data.id);
      if (!ctx) return empty();
      const sportSlug = ctx.sportName ? ctx.sportName.toLowerCase().replace(/\s+/g, "-") : null;
      const [relatedSessions, relatedClubs, relatedArticles] = await Promise.all([
        fetchRelatedSessions({ sportId: ctx.sportId, city: ctx.city, excludeId: data.id }),
        fetchRelatedClubs({ sportId: ctx.sportId, city: ctx.city }),
        fetchRelatedArticles({ sportSlug, city: ctx.city }),
      ]);
      const nearby = ctx.city
        ? await fetchRelatedSessions({ sportId: null, city: ctx.city, excludeId: data.id })
        : [];
      return {
        relatedSessions,
        relatedClubs,
        relatedSports: hubsFor(ctx.sportName, ctx.city),
        nearby,
        relatedArticles,
      };
    }
    if (data.type === "club") {
      const ctx = await contextForClub(data.id);
      if (!ctx) return empty();
      const sportSlug = ctx.sportName ? ctx.sportName.toLowerCase().replace(/\s+/g, "-") : null;
      const [relatedSessions, relatedClubs, relatedArticles] = await Promise.all([
        fetchRelatedSessions({ sportId: ctx.sportId, city: ctx.city }),
        fetchRelatedClubs({ sportId: ctx.sportId, city: ctx.city, excludeId: ctx.clubId }),
        fetchRelatedArticles({ sportSlug, city: ctx.city }),
      ]);
      return {
        relatedSessions,
        relatedClubs,
        relatedSports: hubsFor(ctx.sportName, ctx.city),
        nearby: ctx.city
          ? await fetchRelatedClubs({ sportId: null, city: ctx.city, excludeId: ctx.clubId })
          : [],
        relatedArticles,
      };
    }
    // article — generic: latest sessions + top clubs + sport hubs + sibling articles
    const [relatedSessions, relatedClubs, relatedArticles] = await Promise.all([
      fetchRelatedSessions({ sportId: null, city: null }),
      fetchRelatedClubs({ sportId: null, city: null }),
      fetchRelatedArticles({ excludeId: data.id }),
    ]);
    return {
      relatedSessions,
      relatedClubs,
      relatedSports: Object.entries(SPORT_HUB_PATHS)
        .filter(([, href]) => isServedSportCityHref(href))
        .map(([s, href]) => ({
          href,
          label: `${s[0].toUpperCase()}${s.slice(1)} in Malaysia`,
          meta: "Hub",
        })),
      nearby: [],
      relatedArticles,
    };
  });

function empty(): RelatedContentPayload {
  return {
    relatedSessions: [],
    relatedClubs: [],
    relatedSports: [],
    nearby: [],
    relatedArticles: [],
  };
}
