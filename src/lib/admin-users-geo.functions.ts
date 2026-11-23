import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import {
  resolveDeclaredCountry,
  COUNTRY_AGGREGATE_PRIVACY_MIN,
  COUNTRY_SHOWCASE_PRIVACY_MIN,
} from "@/lib/admin-country-coordinates";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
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

    const [
      profilesRes,
      sportsRes,
      prefsRes,
      presenceRes,
      classRes,
      profilesCountRes,
      realCountRes,
      privatePrefsRes,
    ] = await Promise.all([
      supabaseAdmin.from("profiles").select("id, city, created_at").limit(50000),
      supabaseAdmin.from("sports").select("id, name"),
      supabaseAdmin.from("user_sport_prefs").select("user_id, favorite_sport_ids").limit(50000),
      supabaseAdmin
        .from("user_presence")
        .select("user_id, last_seen_at")
        .gte("last_seen_at", d7)
        .limit(50000),
      supabaseAdmin.from("account_classifications").select("user_id, account_kind").limit(50000),
      supabaseAdmin.from("profiles").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("account_classifications")
        .select("user_id", { count: "exact", head: true })
        .eq("account_kind", "real"),
      supabaseAdmin.from("profiles_private").select("id, preferred_country").limit(50000),
    ]);
    const totalProfilesCount = profilesCountRes.count ?? 0;
    const totalRealCount = realCountRes.count ?? 0;

    const rawProfiles = profilesRes.data ?? [];
    // T023 / FR-008 — orphan profile rows (no auth.users identity) are a
    // data-integrity condition, never an account kind. They are excluded from
    // every metric scope, including the widened internal/test scope, and are
    // never deleted or relabelled. The report is staff-gated and read-only; if
    // it is unavailable we say so rather than silently counting orphans as real.
    const orphanIds = new Set<string>();
    let orphanScope: "excluded" | "unknown" = "excluded";
    {
      const { data: integrity, error: integrityErr } = await (supabase as any).rpc(
        "get_profile_integrity_report",
      );
      if (integrityErr) {
        orphanScope = "unknown";
      } else {
        for (const row of (integrity ?? []) as Array<{ profile_id?: string }>) {
          if (row?.profile_id) orphanIds.add(row.profile_id);
        }
      }
    }
    // Default metric scope: `real` only. Internal/test/needs_classification and
    // unclassified (orphaned/no row) accounts are excluded unless the caller
    // explicitly passes includeInternalTest=true. Orphans stay excluded either
    // way — see admin-metric-scope.ts.
    const kindByUser = new Map<string, string>(
      ((classRes as any).data ?? []).map((r: any) => [r.user_id, r.account_kind]),
    );
    const preferredCountryByUser = new Map<string, string | null>(
      (privatePrefsRes.data ?? []).map((row) => [row.id, row.preferred_country]),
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
      (sportsRes.data ?? []).map((s: any) => [s.id, s.name]),
    );

    const userTopSport = new Map<string, string>();
    for (const p of prefsRes.data ?? []) {
      const ids: string[] = (p.favorite_sport_ids as any) ?? [];
      if (ids.length) userTopSport.set(p.user_id, sportsById.get(ids[0]) ?? "—");
    }
    // Kept "activeIds" name for local reuse below (7d bucket).
    const activeIds = new Set<string>((presenceRes.data ?? []).map((r: any) => r.user_id));
    const onlineNowIds = new Set<string>(
      (presenceRes.data ?? [])
        .filter((r: any) => r.last_seen_at && r.last_seen_at >= online)
        .map((r: any) => r.user_id),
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
        const key = p.created_at.slice(0, 7); // YYYY-MM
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
        users: includeInternalTest ? totalProfilesCount : totalRealCount,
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
    };
  });
