/**
 * Global admin toggles for each product badge type + a lightweight
 * debug helper so we can verify priority order in production.
 *
 * Settings live in `public.feature_flags` under keys `badge.<type>`.
 * Realtime subscription ensures badges disappear immediately when an
 * admin flips a toggle off.
 */
import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import type { ProductBadge } from "@/lib/store-badges";

export const BADGE_TYPES: ProductBadge[] = [
  "best_seller",
  "sale",
  "new",
  "low_stock",
  "limited",
];

export const BADGE_FLAG_KEY = (b: ProductBadge) => `badge.${b}`;

export type BadgeEnabledMap = Record<ProductBadge, boolean>;

const DEFAULTS: BadgeEnabledMap = {
  best_seller: true,
  sale: true,
  new: true,
  low_stock: true,
  limited: true,
};

export async function fetchBadgeSettings(): Promise<BadgeEnabledMap> {
  const keys = BADGE_TYPES.map(BADGE_FLAG_KEY);
  const { data } = await supabase
    .from("feature_flags")
    .select("key, enabled")
    .in("key", keys);
  const out = { ...DEFAULTS };
  for (const row of data ?? []) {
    const b = BADGE_TYPES.find((t) => BADGE_FLAG_KEY(t) === row.key);
    if (b) out[b] = !!row.enabled;
  }
  return out;
}

export function useBadgeSettings() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["badge-settings"],
    queryFn: fetchBadgeSettings,
    staleTime: 60_000,
    initialData: DEFAULTS,
  });

  useEffect(() => {
    const ch = createSafeChannel("badge-settings");
    if (!ch) return;
    ch.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "feature_flags" },
      () => qc.invalidateQueries({ queryKey: ["badge-settings"] }),
    ).subscribe();
    return () => {
      try {
        supabase.removeChannel(ch);
      } catch {
        /* noop */
      }
    };
  }, [qc]);

  return query.data ?? DEFAULTS;
}

export function filterEnabledBadges(
  badges: ProductBadge[] | undefined | null,
  enabled: BadgeEnabledMap,
): ProductBadge[] {
  if (!badges) return [];
  return badges.filter((b) => enabled[b] !== false);
}

/**
 * Debug mode — surfaces which rule won for each product. Enabled via
 * URL param `?badges_debug=1` or `localStorage.badges_debug = "1"`. Safe
 * for production because it's read-only and opt-in per browser.
 */
export function useBadgeDebug(): boolean {
  return useMemo(() => {
    if (typeof window === "undefined") return false;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("badges_debug") === "1") {
        window.localStorage.setItem("badges_debug", "1");
        return true;
      }
      if (url.searchParams.get("badges_debug") === "0") {
        window.localStorage.removeItem("badges_debug");
        return false;
      }
      return window.localStorage.getItem("badges_debug") === "1";
    } catch {
      return false;
    }
  }, []);
}
