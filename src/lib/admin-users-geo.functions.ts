import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { readCompleteUsersGeoSource } from "@/lib/admin-users-geo-source";
import {
  resolveDeclaredCountry,
  COUNTRY_AGGREGATE_PRIVACY_MIN,
  COUNTRY_SHOWCASE_PRIVACY_MIN,
} from "@/lib/admin-country-coordinates";

async function assertAdmin(supabase: any, userId: string) {
  if (!userId) throw new Error("Forbidden");
  for (const role of ADMIN_AUTHORITY_ROLES) {
    const { data, error } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: role,
    });
    if (error) throw new Error("Role check unavailable");
    if (data === true) return;
  }
  throw new Error("Forbidden");
}

/**
 * Aggregate-only admin geo + behavior data for /admin/users Map & Analytics
 * tabs. Service-role read with explicit projections — never returns PII.
 */
export const getAdminUsersGeo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { includeInternalTest?: boolean; privacyLevel?: "operations" | "showcase" }) =>
    z.object({
      includeInternalTest: z.boolean().optional(),
      privacyLevel: z.enum(["operations", "showcase"]).optional(),
    }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertAdmin(supabase, userId);
    // Showcase always strips internal/test even if the client requests otherwise.
    const includeInternalTest = data?.privacyLevel === "showcase" ? false : !!data?.includeInternalTest;
    const minimumGroupCount = data?.privacyLevel === "showcase"
      ? COUNTRY_SHOWCASE_PRIVACY_MIN : COUNTRY_AGGREGATE_PRIVACY_MIN;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { normalizeCountryName, resolveCity } = await import("@/lib/admin-cities");
    const { selectMetricProfiles } = await import("@/lib/admin-metric-scope");

    const now = Date.now();
    const ONLINE_NOW_WINDOW_MS = 5 * 60 * 1000;
    const online = new Date(now - ONLINE_NOW_WINDOW_MS).toISOString();
    const d7 = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    const d30 = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();

    const [rawProfiles, sports, prefs, presence, classifications, privatePrefs] = await Promise.all([
      readCompleteUsersGeoSource("profiles", (from, to) => supabaseAdmin
        .from("profiles").select("id, city, created_at", { count: "exact" })
        .order("id").range(from, to), (row) => row.id),
      readCompleteUsersGeoSource("sports", (from, to) => supabaseAdmin
        .from("sports").select("id, name", { count: "exact" })
        .order("id").range(from, to), (row) => row.id),
      readCompleteUsersGeoSource("sport_preferences", (from, to) => supabaseAdmin
        .from("user_sport_prefs").select("user_id, favorite_sport_ids", { count: "exact" })
        .order("user_id").range(from, to), (row) => row.user_id),
      readCompleteUsersGeoSource("presence", (from, to) => supabaseAdmin
        .from("user_presence").select("user_id, last_seen_at", { count: "exact" })
        .gte("last_seen_at", d7).order("user_id").range(from, to), (row) => row.user_id),
      readCompleteUsersGeoSource("account_classifications", (from, to) => supabaseAdmin
        .from("account_classifications").select("user_id, account_kind", { count: "exact" })
        .order("user_id").range(from, to), (row) => row.user_id),
      readCompleteUsersGeoSource("declared_country", (from, to) => supabaseAdmin
        .from("profiles_private").select("id, preferred_country", { count: "exact" })
        .order("id").range(from, to), (row) => row.id),
    ]);
    // T023 / FR-008 — orphan profile rows (no auth.users identity) are a
    // data-integrity condition, never an account kind. They are excluded from
    // every metric scope, including the widened internal/test scope, and are
    // never deleted or relabelled. The report is staff-gated and read-only; if
    // it is unavailable we say so rather than silently counting orphans as real.
    const orphanIds = new Set<string>();
    let orphanScope: "excluded" | "unknown" = "unknown";
    const integrity = await readCompleteUsersGeoSource<{ profile_id: string }>(
      "profile_integrity",
      (from, to) => supabase.rpc("get_profile_integrity_report", {}, { count: "exact" })
        .order("profile_id").range(from, to),
      (row) => row.profile_id,
    );
    for (const row of integrity) orphanIds.add(row.profile_id);
    orphanScope = "excluded";
    // Default metric scope: `real` only. Internal/test/needs_classification and
    // unclassified (orphaned/no row) accounts are excluded unless the caller
    // explicitly passes includeInternalTest=true. Orphans stay excluded either
    // way — see admin-metric-scope.ts.
    const kindByUser = new Map<string, string>(
      classifications.map((row) => [row.user_id, row.account_kind]),
    );
    const preferredCountryByUser = new Map<string, string | null>(
      privatePrefs.map((row) => [row.id, row.preferred_country]),
    );
    const profiles = selectMetricProfiles(
      rawProfiles,
      kindByUser,
      orphanIds,
      includeInternalTest,
    );
    const excludedByClassification = rawProfiles.length - profiles.length;
    const excludedOrphans = rawProfiles.filter((p: any) => orphanIds.has(p.id)).length;

    const sportsById = new Map<string, string>(
      sports.map((sport) => [sport.id, sport.name]),
    );

    const metricProfileIds = new Set(profiles.map((profile) => profile.id));
    const userTopSport = new Map<string, string>();
    for (const p of prefs) {
      if (!metricProfileIds.has(p.user_id)) continue;
      const ids: string[] = (p.favorite_sport_ids as any) ?? [];
      if (ids.length) userTopSport.set(p.user_id, sportsById.get(ids[0]) ?? "—");
    }
    // Kept "activeIds" name for local reuse below (7d bucket).
    const activeIds = new Set<string>(presence.map((row) => row.user_id));
    const onlineNowIds = new Set<string>(
      presence
        .filter((row) => row.last_seen_at && row.last_seen_at >= online)
        .map((row) => row.user_id),
    );

    type Bucket = {
      city: string;
      country: string;
      lat: number;
      lng: number;
      count: number;
      active7d: number;
      new30d: number;
      sportTally: Record<string, number>;
    };
    const buckets = new Map<string, Bucket>();
    const countrySet = new Set<string>();
    let onlineNow = 0;
    let active7d = 0;
    const monthGrowth = new Map<string, number>();
    // Declared country is not a measured current location. When city is missing,
    // aggregate ONLY the user's explicit preferred country, never infer a city.
    const countryFallbacks = new Map<string, {
      code: string; country: string; lat: number; lng: number;
      count: number; active7d: number; new30d: number;
    }>();
    let unmapped = 0;

    for (const p of profiles) {
      if (onlineNowIds.has(p.id)) onlineNow++;
      if (activeIds.has(p.id)) active7d++;
      if (p.created_at) {
        const created = Date.parse(p.created_at);
        if (!Number.isFinite(created)) throw new Error("User analytics source unavailable: profile_timestamp");
        // Malaysia calendar month, independent of the execution host timezone.
        const key = new Date(created + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
        monthGrowth.set(key, (monthGrowth.get(key) ?? 0) + 1);
      }
      const coord = resolveCity(p.city);
      if (!coord) {
        const explicitCountry = normalizeCountryName(
          preferredCountryByUser.get(p.id),
        );
        if (explicitCountry) {
          countrySet.add(explicitCountry);
          const anchor = resolveDeclaredCountry(explicitCountry);
          // Only classified real, non-orphan users can qualify a country
          // group; test accounts must never create location pins.
          if (anchor && kindByUser.get(p.id) === "real" && !orphanIds.has(p.id)) {
            const group = countryFallbacks.get(anchor.code) ?? { ...anchor, count: 0, active7d: 0, new30d: 0 };
            group.count++;
            if (activeIds.has(p.id)) group.active7d++;
            if (p.created_at && p.created_at > d30) group.new30d++;
            countryFallbacks.set(anchor.code, group);
          }
        }
        unmapped++;
        continue;
      }
      // Internal/test profiles may contribute to explicitly widened admin
      // counters, but MUST NEVER qualify or color a geographic pin.
      if (kindByUser.get(p.id) !== "real" || orphanIds.has(p.id)) continue;
      countrySet.add(coord.country);
      const key = coord.key;
      let b = buckets.get(key);
      if (!b) {
        b = {
          city: key.replace(/\b\w/g, (letter) => letter.toUpperCase()),
          country: coord.country,
          lat: coord.lat,
          lng: coord.lng,
          count: 0,
          active7d: 0,
          new30d: 0,
          sportTally: {},
        };
        buckets.set(key, b);
      }
      b.count++;
      if (activeIds.has(p.id)) b.active7d++;
      if (p.created_at && p.created_at > d30) b.new30d++;
      const sport = userTopSport.get(p.id);
      if (sport) b.sportTally[sport] = (b.sportTally[sport] ?? 0) + 1;
    }

    const cities = Array.from(buckets.values()).map((b) => {
      const topSport = Object.entries(b.sportTally).sort((a, z) => z[1] - a[1])[0]?.[0] ?? "—";
      return {
        city: b.city,
        country: b.country,
        lat: b.lat,
        lng: b.lng,
        count: b.count,
        active7d: b.active7d,
        new30d: b.new30d,
        topSport,
      };
    });

    // Never leak a below-threshold city's name through the HUD "Top hub"
    // while its map pin and city list are suppressed.
    const topCity = cities
      .filter((city) => city.count >= minimumGroupCount)
      .sort((a, b) => b.count - a.count)[0]?.city ?? "—";

    const growth = Array.from(monthGrowth.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([month, count]) => ({ month, count }));

    // sport totals (analytics)
    const sportTotals: Record<string, number> = {};
    for (const [uid, sport] of userTopSport.entries()) {
      if (!sport) continue;
      void uid;
      sportTotals[sport] = (sportTotals[sport] ?? 0) + 1;
    }
    const topSports = Object.entries(sportTotals)
      .sort((a, z) => z[1] - a[1])
      .slice(0, 10)
      .map(([name, count]) => ({ name, count }));

    return {
      // Server-side privacy filtering prevents suppressed bucket names/counts
      // from ever reaching the browser, including Showcase network responses.
      cities: cities.filter((city) => city.count >= minimumGroupCount),
      countryFallbacks: Array.from(countryFallbacks.values())
        .filter((bucket) => bucket.count >= minimumGroupCount),
      totals: {
        users: profiles.length,
        countries: countrySet.size,
        topCity,
        onlineNow,
        active7d,
        // Kept for back-compat with any legacy consumer; new code should read
        // `onlineNow` (5-minute heartbeat) or `active7d` (7-day) explicitly.
        activeNow: active7d,
        unmapped,
        excludedByClassification,
        excludedOrphans,
        orphanScope,
        scope: includeInternalTest ? "all_accounts" : "real_only",
      },
      growth,
      topSports,
      reportingTimezone: "Asia/Kuala_Lumpur" as const,
      sourceCompleteness: "complete" as const,
    };
  });
