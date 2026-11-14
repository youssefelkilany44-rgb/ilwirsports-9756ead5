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
  authorizedBadges: Record<string, string> = {},
): string {
  if (!config) return standardLineupText;
  const prices = [...config.tiers].sort((a, b) => a.halves - b.halves)
    .map((tier) => `${splitHalvesTierLabel(tier.halves, config.halves_count)} RM${(tier.price_cents / 100).toFixed(2)}`)
    .join(" · ");
  const offered = [...config.tiers].sort((a, b) => a.halves - b.halves)
    .map((tier) => splitHalvesTierLabel(tier.halves, config.halves_count));
  const counts = offered.map((label) => ({
    label,
    count: Object.values(authorizedBadges).filter((badge) => badge === label).length,
  })).filter((tier) => tier.count > 0);
  return [
    standardLineupText,
    "",
    "⚽ *PAY AS YOU PLAY* · Make every half count",
    `Choose your match time: ${prices}`,
    counts.length
      ? `Current picks: ${counts.map((t) => `${t.label} × ${t.count}`).join(" · ")}`
      : "Pick your half or full-match package when you join.",
    "The host confirms rotation, exact playing periods and positions before kickoff.",
    "Play with purpose. Lead with Iman, Workrate, Ikhlas and Respect.",
  ].join("\n");
}
