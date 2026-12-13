/**
 * F66 — the one place that decides what a session's "join price" is.
 *
 * On a split-halves (pay-as-you-play) session `sessions.fee_cents` is the FULL package price by
 * design: `createSessionCore` refuses a create whose fee is not exactly the full-match price, and
 * the edit path binds the same number into the QR attestation. It is honest, and it is not the
 * price a player pays to get in. Every surface that printed it as "the price" told the player the
 * most the session can cost.
 *
 * The rule, in one place: when a ladder is known, the join price is the CHEAPEST package and every
 * surface must say "from". When it is not known, fall back to `fee_cents` exactly as before. Never
 * invent a number, and never let a surface guess.
 *
 * Deliberately free of React, i18n and Supabase: the caller supplies the ladder it already has -
 * the session row's config, or the tiers `useSessionSplitHalvesCardPrices` returns.
 */
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";

export type JoinPriceTier = {
  /** Segment count: 1..halves_count. The highest one is the FULL package. */
  halves: number;
  /** Display label as the app already renders it: "1H", "2H", "FULL". */
  label: string;
  cents: number;
};

export type JoinPrice =
  | { kind: "free" }
  /** One number, no ladder: today's behaviour for a flat-fee session. */
  | { kind: "single"; cents: number; amount: string }
  /** A ladder: quote the cheapest package and say "from". */
  | { kind: "from"; cents: number; amount: string; tiers: JoinPriceTier[]; packages: string }
  /** A paid session whose ladder could not be read. Callers must not quote a number. */
  | { kind: "unknown" };

const CURRENCY_FALLBACK = "MYR";

function money(cents: number, currency: string): string {
  return `${currency} ${(cents / 100).toFixed(2)}`;
}

/** Tiers from a raw config, labelled the way the app labels them. */
export function joinPriceTiersFromConfig(config: SplitHalvesConfig | null | undefined): JoinPriceTier[] | null {
  if (!config || typeof config !== "object") return null;
  const count = Number(config.halves_count);
  const tiers = Array.isArray(config.tiers) ? config.tiers : null;
  if (!tiers || tiers.length === 0 || !Number.isInteger(count) || count < 2) return null;
  const usable = tiers.filter(
    (tier) =>
      tier &&
      Number.isInteger(tier.halves) &&
      tier.halves >= 1 &&
      tier.halves <= count &&
      Number.isFinite(tier.price_cents),
  );
  if (usable.length === 0) return null;
  return usable
    .map((tier) => ({
      halves: tier.halves,
      label: tier.halves === count ? "FULL" : `${tier.halves}H`,
      cents: Math.max(0, Math.round(tier.price_cents)),
    }))
    .sort((a, b) => a.halves - b.halves);
}

/**
 * The join price for a session.
 *
 * `tiers` wins over `split_halves` when both are given: a caller that already fetched the ladder
 * for this session is the better source. An unreadable ladder on a paid session returns "unknown"
 * rather than quoting `fee_cents`, because that number would be the FULL price presented as the
 * price to join - the exact defect this file exists to stop.
 */
export function sessionJoinPrice(input: {
  fee_cents?: number | null;
  currency?: string | null;
  tiers?: JoinPriceTier[] | null;
  split_halves?: SplitHalvesConfig | null;
}): JoinPrice {
  const currency = (input.currency ?? "").trim() || CURRENCY_FALLBACK;
  const fee = Math.max(0, Math.round(Number(input.fee_cents ?? 0) || 0));
  const tiers =
    input.tiers && input.tiers.length > 0
      ? [...input.tiers]
          .filter((tier) => tier && Number.isFinite(tier.cents))
          .map((tier) => ({ ...tier, cents: Math.max(0, Math.round(tier.cents)) }))
          .sort((a, b) => a.halves - b.halves)
      : joinPriceTiersFromConfig(input.split_halves);

  if (tiers && tiers.length > 0) {
    const cheapest = tiers[0];
    if (cheapest.cents <= 0) return { kind: "free" };
    return {
      kind: "from",
      cents: cheapest.cents,
      amount: money(cheapest.cents, currency),
      tiers,
      packages: tiers.map((tier) => tier.label).join(" / "),
    };
  }
  // Packages are configured but the ladder could not be read. Quoting fee_cents here would print
  // the FULL price as the price to join, which is the defect. Say nothing instead.
  const packagesConfigured =
    (input.tiers != null && input.tiers.length > 0) || input.split_halves != null;
  if (packagesConfigured) return { kind: "unknown" };
  if (fee > 0) return { kind: "single", cents: fee, amount: money(fee, currency) };
  return { kind: "free" };
}

/**
 * True when this session sells packages, whatever the caller could read. Used by surfaces that
 * must not print a flat per-head number at all - even when the ladder failed to load.
 */
export function sessionSellsPackages(input: {
  tiers?: JoinPriceTier[] | null;
  split_halves?: SplitHalvesConfig | null;
}): boolean {
  if (input.tiers && input.tiers.length > 0) return true;
  return joinPriceTiersFromConfig(input.split_halves) != null;
}
