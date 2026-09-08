/**
 * WORKER B (Wave 2 · W3 competition) — Flex entry RUNTIME composer.
 *
 * Pure, no I/O. `flex-journey.ts` was wired only to the wizard (FLEX_SPORTS);
 * `flexNext` / `flexAvailable` / `FLEX_DOMINANT_ACTION` had zero runtime
 * consumers. This module is the first: it derives the ONE current stage from
 * REAL database state and returns the events the UI may offer plus the single
 * dominant action — the one-decision-screen contract the journey encodes.
 *
 * Schema verified against current migrations (never invented):
 * - `league_seasons`: id, league_id, entry_fee_cents>=0, currency, max_teams,
 *   status(draft|open|active|completed). Sources: 20260617211958 + 20260618005400.
 * - `flex_players`: UNIQUE(season_id, user_id), division_id NULLABLE, status
 *   active|withdrawn. Source: 20260618020703.
 * - `flex_matches.status`: proposed|accepted|attended|reported|confirmed|
 *   disputed|void. Source: 20260618020703.
 * - `flex_match_results.status`: pending_confirm|confirmed|disputed|
 *   auto_confirmed. Source: 20260618020703 + 20260618021645 (counter_*).
 *
 * Money discipline (matches competition-entry.ts + the paid rail):
 * - Capacity is checked BEFORE any fee is quoted (reserve → fee → pay).
 * - The authoritative fee is EXACTLY league_seasons.entry_fee_cents in integer
 *   cents. Flex entry carries NO member discount and NO promo surface today —
 *   competitionFee is deliberately NOT applied here, because quoting a
 *   discount the checkout never honors would be a second price. If a discount
 *   ever applies, it belongs in startFlexEntryCheckout, not in this display.
 */
import {
  FLEX_DOMINANT_ACTION,
  flexAvailable,
  type FlexEvent,
  type FlexStage,
} from "@/lib/flex-journey";

export type FlexMatchStatus =
  | "proposed"
  | "accepted"
  | "attended"
  | "reported"
  | "confirmed"
  | "disputed"
  | "void";

export interface FlexSeasonSnapshot {
  id: string;
  status: "draft" | "open" | "active" | "completed" | string;
  entry_fee_cents: number;
  currency: string | null;
  max_teams: number;
}

export interface FlexPlayerSnapshot {
  id: string;
  division_id: string | null;
  status: string;
}

export interface FlexMatchSnapshot {
  id: string;
  status: FlexMatchStatus;
  /** True when the caller is side A (proposer side); informational only. */
  mine: boolean;
}

export interface FlexEntryInput {
  season: FlexSeasonSnapshot | null;
  /** COUNT(flex_players) for the season. Capacity authority is the table. */
  playerCount: number;
  myPlayer: FlexPlayerSnapshot | null;
  /** A still-pending orders row with notes flex_entry:<season>:% exists. */
  hasPendingOrder: boolean;
  myMatches: FlexMatchSnapshot[];
}

export interface FlexEntryState {
  stage: FlexStage;
  /** Events the UI may offer in this stage (drives one-action screens). */
  events: FlexEvent[];
  /** The one dominant action for this stage (mobile-first). */
  dominant: string;
  full: boolean;
  free: boolean;
  eligible: boolean;
  reasons: string[];
}

/**
 * Server-authoritative fee in integer cents. Refuses non-integer, negative,
 * and non-finite values fail-closed — a fee that cannot be represented is
 * never quoted as 0 (free) by accident.
 */
export function authoritativeFlexFee(season: FlexSeasonSnapshot): {
  fee_cents: number;
  currency: string;
  free: boolean;
} {
  const fee = season.entry_fee_cents;
  if (!Number.isInteger(fee) || fee < 0) {
    throw new Error("fee_unrepresentable: entry_fee_cents must be a non-negative integer");
  }
  return {
    fee_cents: fee,
    currency: (season.currency || "MYR").toUpperCase(),
    free: fee === 0,
  };
}

/** Match row → journey stage for the match half of the journey. */
export function flexStageForMatch(status: FlexMatchStatus): FlexStage {
  switch (status) {
    case "proposed":
      return "proposing";
    case "accepted":
      return "scheduled";
    case "attended":
      return "played_unreported";
    case "reported":
      return "reported_awaiting_confirm";
    case "disputed":
      return "disputed";
    case "confirmed":
      return "standings";
    case "void":
      return "opponents";
  }
}

/**
 * Derive the journey stage from database state. Deterministic: same input →
 * same stage. Every returned stage is validated against flexAvailable so a
 * stage with no legal events can never reach a screen.
 */
export function deriveFlexEntryState(input: FlexEntryInput): FlexEntryState {
  const reasons: string[] = [];
  const fail = (
    stage: FlexStage,
    extra: Partial<FlexEntryState> = {},
  ): FlexEntryState => {
    const events = flexAvailable(stage);
    return {
      stage,
      events,
      dominant: FLEX_DOMINANT_ACTION[stage],
      full: false,
      free: false,
      eligible: false,
      reasons,
      ...extra,
    };
  };

  const { season } = input;
  if (!season) {
    reasons.push("Season not found.");
    return fail("discover");
  }
  if (season.status === "draft") {
    reasons.push("Season is still a draft — registration is not open.");
    return fail("discover");
  }
  if (season.status === "completed") {
    reasons.push("Season is complete — standings are final.");
    const st: FlexEntryState = {
      stage: "completed",
      events: flexAvailable("completed"),
      dominant: FLEX_DOMINANT_ACTION["completed"],
      full: false,
      free: false,
      eligible: false,
      reasons,
    };
    return st;
  }

  const fee = authoritativeFlexFee(season);
  const full = input.playerCount >= season.max_teams;
  const base = { full, free: fee.free };

  if (!input.myPlayer || input.myPlayer.status === "withdrawn") {
    if (input.myPlayer?.status === "withdrawn") reasons.push("You withdrew from this season.");
    if (full) {
      reasons.push(`Season is full (${input.playerCount}/${season.max_teams}).`);
      return fail("capacity_check", { ...base, eligible: false });
    }
    if (!fee.free && input.hasPendingOrder) {
      reasons.push("Payment is in flight — complete it to confirm your place.");
      return fail("join_pending_payment", { ...base, eligible: true });
    }
    reasons.push(
      fee.free
        ? "Free entry — joining confirms your place immediately."
        : `Entry fee MYR ${(fee.fee_cents / 100).toFixed(2)} — quoted now, charged only at checkout.`,
    );
    return fail("fee_review", { ...base, eligible: true });
  }

  if (!input.myPlayer.division_id) {
    reasons.push("Entry confirmed — waiting for division placement.");
    return fail("confirmed", { ...base, eligible: true });
  }

  // Placed: the match half of the journey. The most advanced match decides;
  // a fresh dashboard with no matches is the challenge surface.
  if (input.myMatches.length === 0) {
    reasons.push("Placed in your division — challenge an opponent.");
    return fail("dashboard", { ...base, eligible: true });
  }
  const order: FlexMatchStatus[] = [
    "disputed",
    "reported",
    "attended",
    "proposed",
    "accepted",
    "confirmed",
    "void",
  ];
  const top = input.myMatches
    .slice()
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0]!;
  const stage = flexStageForMatch(top.status);
  reasons.push(`Latest match is ${top.status}.`);
  return fail(stage, { ...base, eligible: true });
}
