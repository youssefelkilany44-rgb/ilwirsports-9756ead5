/**
 * Phase 6.1 — Entity Backfill server functions.
 *
 * Three concerns, kept in one module so the admin page can run them
 * from a single dashboard:
 *
 *  1. List + bulk-update sessions missing city/venue (Build 1)
 *  2. Create clubs linked to sport + city (Build 2)
 *  3. Quick-seed club presets across priority cities (Build 3)
 *  4. Readiness report per sport (Build 4 + Build 5 unlock flag)
 *
 * Real data only — quick-seed creates club rows but never fake
 * sessions, members, or attendance.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SPORTS, COUNTRIES, citySlug } from "@/lib/seo-taxonomy";
import { hasAdminAuthority } from "@/lib/require-admin.server";

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!hasAdminAuthority((data ?? []).map((r: any) => r.role))) throw new Error("Admin access required");
}

function inferCountryCode(city: string | null | undefined): string | null {
  if (!city) return null;
  const needle = city.trim().toLowerCase();
  for (const c of COUNTRIES) {
    if (c.primaryCities.some((pc) => pc.toLowerCase() === needle)) return c.code;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 1. Session backfill                                                 */
/* ------------------------------------------------------------------ */

const ListInput = z.object({
  sport_slug: z.string().optional(),
  missing: z.enum(["city", "venue", "any"]).default("city"),
  limit: z.number().int().min(1).max(500).default(200),
});

export const listSessionsForBackfill = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ListInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    let q = supabaseAdmin
      .from("sessions")
      .select("id, title, start_at, sport_id, city, venue_name, venue_id, lat, lng")
      .order("start_at", { ascending: false })
      .limit(data.limit);
    if (data.sport_slug) {
      const { data: sport } = await supabaseAdmin
        .from("sports")
        .select("id")
        .eq("slug", data.sport_slug)
        .maybeSingle();
      if (sport) q = q.eq("sport_id", sport.id);
    }
    if (data.missing === "city") q = q.is("city", null);
    if (data.missing === "venue") q = q.is("venue_id", null);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return { rows: rows ?? [] };
  });

const BulkUpdateInput = z.object({
  session_ids: z.array(z.string().uuid()).min(1).max(500),
  city: z.string().min(1).optional(),
  venue_name: z.string().min(1).optional(),
});

export const bulkUpdateSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => BulkUpdateInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const patch: { city?: string; venue_name?: string } = {};
    if (data.city) patch.city = data.city.trim();
    if (data.venue_name) patch.venue_name = data.venue_name.trim();
    if (Object.keys(patch).length === 0) throw new Error("No fields to update");
    const { error, count } = await supabaseAdmin
      .from("sessions")
      .update(patch, { count: "exact" })
      .in("id", data.session_ids);
    if (error) throw new Error(error.message);
    return { updated: count ?? data.session_ids.length };
  });

/* ------------------------------------------------------------------ */
/* 2 + 3. Club seeding (single + quick-seed presets)                   */
/* ------------------------------------------------------------------ */

const SEED_SPORTS = [
  "football",
  "futsal",
  "badminton",
  "basketball",
  "running",
  "cycling",
  "volleyball",
  "swimming",
] as const;

const QUICK_PRESETS: { country: string; cities: string[] }[] = [
  {
    country: "Malaysia",
    cities: ["Kuala Lumpur", "Petaling Jaya", "Shah Alam", "Johor Bahru", "Penang"],
  },
  { country: "Singapore", cities: ["Singapore"] },
  { country: "Indonesia", cities: ["Jakarta"] },
  { country: "United Arab Emirates", cities: ["Dubai"] },
  { country: "Saudi Arabia", cities: ["Riyadh"] },
  { country: "Egypt", cities: ["Cairo"] },
  { country: "United Kingdom", cities: ["London"] },
  { country: "United States", cities: ["New York"] },
  { country: "Australia", cities: ["Sydney"] },
];

export const listQuickSeedPresets = createServerFn({ method: "GET" }).handler(async () => ({
  presets: QUICK_PRESETS,
  sports: SEED_SPORTS,
}));

const CreateClubsInput = z.object({
  clubs: z
    .array(
      z.object({
        sport_slug: z.string(),
        city: z.string().min(1),
        name: z.string().min(2),
        description: z.string().optional(),
      }),
    )
    .min(1)
    .max(200),
});

async function insertClubs(
  owner: string,
  items: { sport_slug: string; city: string; name: string; description?: string }[],
) {
  // Resolve sport ids in one round-trip
  const slugs = [...new Set(items.map((i) => i.sport_slug))];
  const { data: sports, error: sErr } = await supabaseAdmin
    .from("sports")
    .select("id, slug")
    .in("slug", slugs);
  if (sErr) throw new Error(sErr.message);
  const sportMap = new Map((sports ?? []).map((s: any) => [s.slug, s.id]));

  // Pre-fetch existing slugs so we skip duplicates
  const desiredSlugs = items.map((i) => `${citySlug(i.city)}-${i.sport_slug}-club`);
  const { data: existing } = await supabaseAdmin
    .from("clubs")
    .select("slug")
    .in("slug", desiredSlugs);
  const existingSet = new Set((existing ?? []).map((r: any) => r.slug));

  const created: string[] = [];
  const skipped: { slug: string; reason: string }[] = [];

  for (const it of items) {
    const sport_id = sportMap.get(it.sport_slug);
    if (!sport_id) {
      skipped.push({ slug: it.sport_slug, reason: "unknown_sport" });
      continue;
    }
    const slug = `${citySlug(it.city)}-${it.sport_slug}-club`;
    if (existingSet.has(slug)) {
      skipped.push({ slug, reason: "duplicate" });
      continue;
    }
    const { error } = await supabaseAdmin.from("clubs").insert({
      slug,
      name: it.name,
      description: it.description ?? null,
      sport_id,
      city: it.city.trim(),
      owner_id: owner,
      is_public: true,
      is_recruiting: true,
    });
    if (error) {
      skipped.push({ slug, reason: error.message });
      continue;
    }
    created.push(slug);
    existingSet.add(slug);
  }
  return { created, skipped };
}

export const createClubs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CreateClubsInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertAdmin(userId);
    return insertClubs(userId, data.clubs);
  });

const QuickSeedInput = z.object({
  country: z.string().min(1),
  sports: z.array(z.string()).min(1).optional(),
});

export const quickSeedClubs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => QuickSeedInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertAdmin(userId);
    const preset = QUICK_PRESETS.find(
      (p) => p.country.toLowerCase() === data.country.toLowerCase(),
    );
    if (!preset) throw new Error(`Unknown preset: ${data.country}`);
    const sports = data.sports?.length ? data.sports : [...SEED_SPORTS];
    const items: { sport_slug: string; city: string; name: string }[] = [];
    for (const city of preset.cities) {
      for (const slug of sports) {
        const sport = SPORTS.find((s) => s.slug === slug);
        if (!sport) continue;
        items.push({
          sport_slug: slug,
          city,
          name: `${city} ${sport.name} Club`,
        });
      }
    }
    return insertClubs(userId, items);
  });

/* ------------------------------------------------------------------ */
/* 4 + 5. Readiness report (per sport, with unlock flag)               */
/* ------------------------------------------------------------------ */

export const getReadinessReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin((context as any).userId);

    const { data: sports } = await supabaseAdmin
      .from("sports")
      .select("id, slug, name")
      .in("slug", [...SEED_SPORTS]);

    const rows: any[] = [];
    for (const sport of sports ?? []) {
      const [{ data: sess }, { data: clubs }] = await Promise.all([
        supabaseAdmin.from("sessions").select("city").eq("sport_id", sport.id),
        supabaseAdmin.from("clubs").select("city").eq("sport_id", sport.id),
      ]);
      const byCity = new Map<string, { sessions: number; clubs: number }>();
      const bump = (c: any, k: "sessions" | "clubs") => {
        const v = (c ?? "").trim();
        if (!v) return;
        const cur = byCity.get(v) ?? { sessions: 0, clubs: 0 };
        cur[k] += 1;
        byCity.set(v, cur);
      };
      (sess ?? []).forEach((r: any) => bump(r.city, "sessions"));
      (clubs ?? []).forEach((r: any) => bump(r.city, "clubs"));

      const readyCities = [...byCity.entries()].filter(([, v]) => v.sessions >= 3 || v.clubs >= 2);
      const countries = new Set(
        readyCities.map(([city]) => inferCountryCode(city)).filter(Boolean),
      );

      rows.push({
        sport_slug: sport.slug,
        sport_name: sport.name,
        total_sessions: (sess ?? []).length,
        total_clubs: (clubs ?? []).length,
        cities_total: byCity.size,
        cities_ready: readyCities.length,
        countries: countries.size,
        article_ready: readyCities.length > 0,
        ready_cities: readyCities.map(([city, v]) => ({
          city,
          ...v,
          country_code: inferCountryCode(city),
        })),
      });
    }

    const ready = rows.filter((r) => r.article_ready);
    const blocked = rows.filter((r) => !r.article_ready);
    return {
      generated_at: new Date().toISOString(),
      summary: {
        sports_total: rows.length,
        sports_ready: ready.length,
        sports_blocked: blocked.length,
      },
      rows,
    };
  });
