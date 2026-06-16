import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";

export type FeatureKey = "home" | "sessions" | "chats" | "clubs" | "store" | "tournaments" | "memberships";

export const FEATURE_KEYS: FeatureKey[] = [
  "home",
  "sessions",
  "chats",
  "clubs",
  "store",
  "tournaments",
  "memberships",
];

export type FeatureFlag = {
  key: FeatureKey;
  enabled: boolean;
  status: "coming_soon" | "maintenance";
  title: string | null;
  message: string | null;
  updated_at?: string;
};

type FlagMap = Record<FeatureKey, FeatureFlag>;

const DEFAULTS: FlagMap = FEATURE_KEYS.reduce((acc, k) => {
  acc[k] = { key: k, enabled: true, status: "coming_soon", title: null, message: null };
  return acc;
}, {} as FlagMap);
DEFAULTS.clubs = {
  key: "clubs",
  enabled: false,
  status: "coming_soon",
  title: "Clubs",
  message: "Clubs are being refined.",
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
        status: (row.status === "maintenance" ? "maintenance" : "coming_soon"),
        title: row.title,
        message: row.message,
        updated_at: row.updated_at,
      };
    }
  }
  return map;
}

export function FeatureFlagsProvider({ children }: { children: ReactNode }) {
  const { data } = useQuery({
    queryKey: ["feature_flags"],
    queryFn: fetchFlags,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
  const [live, setLive] = useState<FlagMap | null>(null);

  useEffect(() => {
    const channel = supabase
      .channel("feature_flags_rt")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "feature_flags" },
        async () => {
          try {
            const fresh = await fetchFlags();
            setLive(fresh);
          } catch {
            /* ignore */
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const value = useMemo<FlagMap>(() => live ?? data ?? DEFAULTS, [live, data]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFeatureFlags(): FlagMap {
  return useContext(Ctx);
}

export function useFeatureFlag(key: FeatureKey): FeatureFlag {
  return useContext(Ctx)[key];
}
