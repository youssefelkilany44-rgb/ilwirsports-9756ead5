import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readFlagCache, resolveFlags, writeFlagCache } from "@/lib/feature-flag-cache";

export type FeatureKey =
  | "home"
  | "sessions"
  | "chats"
  | "clubs"
  | "store"
  | "tournaments"
  | "memberships"
  | "home_store_drops"
  | "ai_calls"
  | "clubs_may_create_leagues"
  | "split_halves_hosting"
  | "store_early_access_promo";

export const FEATURE_KEYS: FeatureKey[] = [
  "home",
  "sessions",
  "chats",
  "clubs",
  "store",
  "tournaments",
  "memberships",
  "home_store_drops",
  "ai_calls",
  "clubs_may_create_leagues",
  "split_halves_hosting",
  "store_early_access_promo",
];

/**
 * Switches that set who may act (spec 024 FR-028), not whether a module is on. Bulk enable and disable never
 * touch them, so "enable all modules" can never open league creation to clubs.
 */
export const POLICY_FEATURE_KEYS: FeatureKey[] = ["clubs_may_create_leagues", "split_halves_hosting", "store_early_access_promo"];

/** Module switches: the keys the admin "enable all" and the live count apply to. */
export const MODULE_FEATURE_KEYS: FeatureKey[] = FEATURE_KEYS.filter(
  (k) => !POLICY_FEATURE_KEYS.includes(k),
);

/**
 * What the admin switch shows for a key with no feature_flags row. Module switches keep the historical ON
 * (unchanged). Policy switches fail closed: no row means OFF (spec 024 FR-028).
 */
export function flagDefaultEnabled(key: FeatureKey): boolean {
  return !POLICY_FEATURE_KEYS.includes(key);
}

export type FeatureFlag = {
  key: FeatureKey;
  enabled: boolean;
  status: "coming_soon" | "maintenance";
  title: string | null;
  message: string | null;
  updated_at?: string;
};

type FlagMap = Record<FeatureKey, FeatureFlag>;

/**
 * What a browser assumes before it has ever heard from the server.
 *
 * Optimistic by default so a first paint doesn't flash "unavailable" across
 * the whole app. That optimism is only safe because it is the LAST resort now
 * — see feature-flag-cache: once this browser has seen a real answer, that
 * answer is what a pending or failed fetch falls back to.
 *
 * RULE: when a feature is switched off in production, add it below too.
 * Otherwise the very first load of a brand-new browser renders it as live,
 * which is what happened to Tournaments.
 */
const DEFAULTS: FlagMap = FEATURE_KEYS.reduce((acc, k) => {
  acc[k] = { key: k, enabled: true, status: "coming_soon", title: null, message: null };
  return acc;
}, {} as FlagMap);
DEFAULTS.clubs = {
  key: "clubs",
  // ON: the live feature_flags row reads enabled=true and the owner confirmed
  // it 2026-09-02. DEFAULTS is the LAST resort in resolveFlags (live ?? fetched
  // ?? cached ?? defaults), so it is what a brand-new browser - and Googlebot -
  // paints before the fetch resolves. Leaving it false made ilwirsports.app
  // /clubs render COMING SOON to every guest. Same defect, same fix, as
  // tournaments. Fail-closed still holds for features genuinely off in prod
  // (home_store_drops, ai_calls); it means "match production", not "always off".
  enabled: true,
  status: "coming_soon",
  title: "Clubs",
  message: "Clubs are being refined.",
};
DEFAULTS.home_store_drops = {
  key: "home_store_drops",
  enabled: false,
  status: "coming_soon",
  title: "Store Drops Coming Soon",
  message: "Jersey drops and merchandise will appear here when the store launches.",
};
DEFAULTS.tournaments = {
  key: "tournaments",
  // ON: the owner is unlocking tournaments in production. The code default
  // must agree or a brand-new visitor's first paint flashes COMING SOON over
  // a live feature. Mirrored by src/test/feature-flag-defaults.test.ts.
  enabled: true,
  status: "coming_soon",
  title: "Tournaments",
  message: "Brackets and live scoring are being prepared.",
};
DEFAULTS.ai_calls = {
  key: "ai_calls",
  enabled: false,
  status: "coming_soon",
  title: "AI Confirm Calls",
  message: "ILWIR will call players who don't reply, so you never chase anyone.",
};

// Policy switch, fail closed. No row means OFF: clubs cannot create leagues until ILWIR turns this on.
// Mirrored by src/test/league-club-flag-ui.test.tsx.
DEFAULTS.clubs_may_create_leagues = {
  key: "clubs_may_create_leagues",
  enabled: false,
  status: "coming_soon",
  title: "Clubs may create leagues",
  message: "Leagues are created by ILWIR.",
};

// Separate admin availability switch: OFF means do not offer this mode to hosts.
// It never cancels or reprices an already joined session. Release flag remains independent.
DEFAULTS.split_halves_hosting = {
  key: "split_halves_hosting",
  enabled: false,
  status: "coming_soon",
  title: "Split-Halves hosting",
  message: "Pay as You Play will be available when ILWIR enables it.",
};

// Feature OFF by default until the owner has verified a real early-access drop.
// This controls promotional surfaces, not product publication or payment permissions.
DEFAULTS.store_early_access_promo = {
  key: "store_early_access_promo",
  enabled: false,
  status: "coming_soon",
  title: "Member early-access promotions",
  message: "Early-access marketing is hidden until an administrator enables it.",
};

const Ctx = createContext<FlagMap>(DEFAULTS);

async function fetchFlags(): Promise<FlagMap> {
  const { data, error } = await supabase.from("feature_flags").select("*");
  if (error) throw error;
  const map = { ...DEFAULTS };
  for (const row of data ?? []) {
    if (FEATURE_KEYS.includes(row.key as FeatureKey)) {
      map[row.key as FeatureKey] = {
        key: row.key as FeatureKey,
        enabled: !!row.enabled,
        status: row.status === "maintenance" ? "maintenance" : "coming_soon",
        title: row.title,
        message: row.message,
        updated_at: row.updated_at,
      };
    }
  }
  // Remember what the server actually said, so a later failed refresh cannot
  // fall back to the optimistic defaults and re-enable a disabled feature.
  writeFlagCache(map);
  return map;
}

/**
 * Flags change a few times a month. The old UNFILTERED realtime channel on
 * feature_flags held a subscription open for every connected client and
 * re-read the table on each change; a 10-minute stale window plus a
 * stale-gated refetch when the tab regains focus is plenty for a kill switch.
 */
export const FEATURE_FLAGS_STALE_MS = 10 * 60_000;

export function FeatureFlagsProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery({
    queryKey: ["feature_flags"],
    queryFn: fetchFlags,
    staleTime: FEATURE_FLAGS_STALE_MS,
    refetchOnWindowFocus: true,
    // A kill switch that gives up after one failure is not a kill switch.
    retry: 3,
  });
  // No realtime push anymore, so there is no `live` map above the fetch.
  const live: FlagMap | null = null;
  // Read once per mount: the owner's last known decision, from this browser.
  const [cached] = useState<FlagMap | null>(() => readFlagCache<FlagMap>());

  const value = useMemo<FlagMap>(
    () => resolveFlags(live, data, cached, DEFAULTS),
    [live, data, cached],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFeatureFlags(): FlagMap {
  return useContext(Ctx);
}

export function useFeatureFlag(key: FeatureKey): FeatureFlag {
  return useContext(Ctx)[key] ?? DEFAULTS[key];
}
