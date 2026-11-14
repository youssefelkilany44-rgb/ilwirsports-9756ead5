/** Opt-in only: session-card public package prices; never fetch private roster IDs. */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  SPLIT_HALVES_RELEASE_ENABLED,
  splitHalvesAllowedSport,
  splitHalvesTierLabel,
} from "@/lib/sessions/split-halves";

export type SplitHalvesCardTier = { label: string; halves: number; cents: number };

export function parseSplitHalvesCardTiers(
  halvesCount: number,
  tiers: Record<string, unknown>,
): SplitHalvesCardTier[] {
  if (![2,3,4].includes(halvesCount) || tiers === null || typeof tiers !== "object") return [];
  const out: SplitHalvesCardTier[] = [];
  for (let halves = 1; halves <= halvesCount; halves += 1) {
    const cents = tiers[String(halves)];
    // Split packages are sold as one complete set, never as a partial row.
    // If any expected tier is missing/invalid, the card must fail closed
    // instead of advertising incomplete or misleading prices.
    if (typeof cents !== "number" || !Number.isInteger(cents) || cents < 0 || cents > 100000) return [];
    out.push({ halves, cents, label: splitHalvesTierLabel(halves, halvesCount) });
  }
  return out;
}

export function useSessionSplitHalvesCardPrices(sessionId: string, sportName: string | null | undefined) {
  return useQuery<SplitHalvesCardTier[] | null>({
    queryKey: ["session-split-halves-card-prices", sessionId],
    enabled: SPLIT_HALVES_RELEASE_ENABLED && splitHalvesAllowedSport(sportName),
    queryFn: async () => {
      const { data, error } = await supabase.from("session_split_halves" as never)
        .select("halves_count,tiers_cents")
        .eq("session_id", sessionId).maybeSingle() as {
          data: { halves_count: number; tiers_cents: Record<string, unknown> } | null;
          error: { message: string } | null;
        };
      if (error) throw new Error(error.message);
      if (!data) return null;
      return parseSplitHalvesCardTiers(data.halves_count, data.tiers_cents);
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });
}
