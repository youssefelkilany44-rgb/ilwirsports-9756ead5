/**
 * A102 screenshot #2: add correct package prices to host/player WhatsApp lineup
 * sharing without implying a specific H1/H2/H3 or position assignment that
 * the current SQL has not stored. The existing lineup builder already applies
 * the caller's roster visibility. Never fetch or disclose extra player names.
 */
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";
import { splitHalvesTierLabel } from "@/lib/sessions/split-halves";

export function withSplitHalvesWhatsAppDetails(
  standardLineupText: string,
  config: SplitHalvesConfig | null,
): string {
  if (!config) return standardLineupText;
  const prices = [...config.tiers].sort((a, b) => a.halves - b.halves)
    .map((tier) => `${splitHalvesTierLabel(tier.halves, config.halves_count)} RM${(tier.price_cents / 100).toFixed(2)}`)
    .join(" · ");
  return [
    standardLineupText,
    "",
    `⚽ Pay as you play — ${config.halves_count} match segments`,
    `Packages: ${prices}`,
    "A package is how many segments a player selected, not an exact H1/H2/H3 assignment.",
    "Ask the host to confirm segment order, team positions and substitutions before kickoff.",
  ].join("\n");
}
