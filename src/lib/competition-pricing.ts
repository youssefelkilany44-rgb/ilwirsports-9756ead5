/**
 * Competition pricing — the single display-side fee breakdown for league,
 * Team League, and tournament entry fees (FR-030, FR-032, FR-032a).
 *
 * Constitution Principle II: the member percentage comes from the league
 * perk table (`leagueMemberDiscount` below, Pro 10 / Elite 25), which the
 * server charge paths import too. One table, one formula (MEM-07).
 * The authoritative discount is applied server-side by the payment rail;
 * this module mirrors the math so card, detail screen, wizard step 7, and
 * the payment summary all show one number.
 *
 * Non-stacking rule (FR-031, D2): a promo of ANY kind — percent, fixed
 * amount, or free shipping — is mutually exclusive with the member
 * discount. A promo zeroes the member percentage, mirroring
 * `store-pricing.ts` computeStoreOrderTotals step 2 exactly. The two
 * discounts never add together.
 *
 * NOTE: `eliteGetsFreeShipping` is deliberately NOT imported. A competition
 * entry has no shipment; shipping has no meaning for an entry fee (spec D2).
 * Do not "complete the parity" — the store concept does not port.
 */
import { formatPriceCents } from "@/lib/store-pricing";
import { hasPerk, type MembershipTier } from "@/lib/membership-perks";

/**
 * League/competition entry member discount — the ONE table shared by the
 * server charge (leagues.functions registerLeagueTeam, flex-leagues
 * startFlexEntryCheckout) and every display surface (MEM-04 / MEM-07).
 * Elite 25% (fees.leagueDiscount25), Pro 10% (fees.leagueDiscount10).
 * This is NOT the Store percentage (Pro 5 / Elite 10) — entry fees and
 * merchandise are priced by different perks.
 */
export function leagueMemberDiscount(tier: MembershipTier | null | undefined): {
  pct: 0 | 10 | 25;
  sourceTier: "pro" | "elite" | null;
} {
  if (!tier) return { pct: 0, sourceTier: null };
  if (hasPerk(tier, "fees.leagueDiscount25")) return { pct: 25, sourceTier: "elite" };
  if (hasPerk(tier, "fees.leagueDiscount10")) return { pct: 10, sourceTier: "pro" };
  return { pct: 0, sourceTier: null };
}

export function leagueDiscountPct(tier: MembershipTier | null | undefined): number {
  return leagueMemberDiscount(tier).pct;
}

/** Amount actually charged after the league member discount (server + display). */
export function applyLeagueMemberDiscount(baseCents: number, pct: number): number {
  const base = Math.max(0, Math.round(baseCents || 0));
  if (base <= 0 || pct <= 0) return base;
  return Math.max(0, Math.round(base * (1 - pct / 100)));
}

export type CompetitionRecipient = "ILWIR" | "club" | "organizer";

export type CompetitionPaymentStatus =
  | "unpaid"
  | "pending"
  | "paid"
  | "refunded"
  | "failed";

export type CompetitionPromo =
  | { kind: "percent"; pct: number }
  | { kind: "amount"; valueCents: number }
  | { kind: "free_shipping" };

export type CompetitionFeeInput = {
  /** What is being paid for — e.g. "Flex League Season 4 entry". */
  item: string;
  /** Season, event, or product context — e.g. "Season 4" or "Raya Cup". */
  context: string;
  /** Entry fee before any discount, in cents. */
  basePriceCents: number;
  /** Membership tier that earns the discount (imported table, never re-tabled). */
  tier: MembershipTier;
  /** Applied promo code, if any. Any kind zeroes the member percentage. */
  promo?: CompetitionPromo | null;
  /**
   * Service/platform fee as ITS OWN line — never folded into basePriceCents
   * (FR-032a). `null` means no service fee exists and renders nothing.
   * Whether ILWIR charges one on competition entries is an unanswered product
   * question (research R2); the type carries it so the answer slots in.
   */
  serviceFeeCents?: number | null;
  /** Who receives the money (FR-023). Club products name the club, not ILWIR. */
  recipient: CompetitionRecipient;
  /** Explicit currency — always present; a bare number is not representable. */
  currency?: string;
  paymentStatus?: CompetitionPaymentStatus;
};

export type FeeBreakdown = {
  item: string;
  context: string;
  basePriceCents: number;
  /** The tier that earned the discount — for the display label. */
  tier: MembershipTier;
  /** Percentage applied off the imported store table (0 when a promo is present). */
  memberDiscountPct: number;
  memberDiscountCents: number;
  promoDiscountCents: number;
  /** Own line, never folded into base. `null` renders nothing (FR-032a). */
  serviceFeeCents: number | null;
  finalCents: number;
  currency: string;
  recipient: CompetitionRecipient;
  paymentStatus: CompetitionPaymentStatus;
};

export function competitionFee(input: CompetitionFeeInput): FeeBreakdown {
  const base = Math.max(0, input.basePriceCents || 0);
  const promo = input.promo ?? null;

  // Non-stacking (FR-031): any promo of any kind zeroes the member percent.
  // Mirrors store-pricing.ts:130-131 — `rewardAmount0 > 0 || rewardFreeShip ?
  // 0 : memberDiscountPct(tier)` extended to percent promos, which are the
  // competition surface's most common code.
  // MEM-07: league perk percentage (Pro 10 / Elite 25), the same table the
  // server charges with — never the Store percentage.
  const memberPct = promo ? 0 : leagueDiscountPct(input.tier);

  // Mirror the server rounding exactly: charged = round(base * (1 - pct/100)).
  const memberDiscountCents = base - applyLeagueMemberDiscount(base, memberPct);

  // A percent promo is a discount off base; an amount promo subtracts fixed
  // cents capped at what remains; free_shipping carries no money value for an
  // entry fee — it zeroes the member discount (mutual exclusion) and nothing more.
  const afterMember = base - memberDiscountCents;
  let promoDiscountCents = 0;
  if (promo?.kind === "percent") {
    promoDiscountCents = Math.round((base * Math.max(0, promo.pct)) / 100);
  } else if (promo?.kind === "amount") {
    promoDiscountCents = Math.min(Math.max(0, promo.valueCents), afterMember);
  }

  // Service fee is its own line: it rides ON TOP of the discounted base and is
  // never folded into basePriceCents (FR-032a).
  const serviceFeeCents =
    input.serviceFeeCents == null ? null : Math.max(0, input.serviceFeeCents);

  const finalCents = Math.max(0, afterMember - promoDiscountCents) + (serviceFeeCents ?? 0);

  return {
    item: input.item,
    context: input.context,
    basePriceCents: base,
    tier: input.tier,
    memberDiscountPct: memberPct,
    memberDiscountCents,
    promoDiscountCents,
    serviceFeeCents,
    finalCents,
    // Currency is always resolved — a bare number is not representable (FR-032).
    currency: (input.currency || "MYR").toUpperCase(),
    recipient: input.recipient,
    paymentStatus: input.paymentStatus ?? "unpaid",
  };
}

export { formatPriceCents };
