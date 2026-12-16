/**
 * MEM-5 — Tournament/league member fee discount label.
 *
 * Reads the current user's tier and renders an inline "Members save …"
 * pill next to the fee. Pure presentation; the server applies the same
 * league perk table (Pro 10% / Elite 25%) at checkout, via the shared
 * `leagueMemberDiscount` / `applyLeagueMemberDiscount` helpers, so the saving
 * shown here is exactly base − charged. Free users see a teaser.
 */
import { useMembership } from "@/hooks/use-membership";
import { hasPerk } from "@/lib/membership-perks";
import { applyLeagueMemberDiscount } from "@/lib/competition-pricing";

export function MemberFeeDiscount({ feeCents }: { feeCents: number }) {
  const { tier, isLoading, isResolved, isError } = useMembership();
  if (isLoading || isError || !isResolved || !tier || !feeCents) return null;

  // Show what the active discount IS for current member; otherwise teaser for free.
  let pct = 0;
  let label = "";
  // Read the SAME keys the charge is computed from. `competitionFee()` in
  // competition-pricing.ts charges via `fees.leagueDiscount25` /
  // `fees.leagueDiscount10`, so the pill must not read the generic
  // `fees.discount25` / `fees.discount10` catalog keys: they carry the same
  // percentages today, which is what makes the split invisible until one of
  // them is edited and a member is quoted a number they are not charged.
  if (hasPerk(tier, "fees.leagueDiscount25")) {
    pct = 25;
    label = "Elite";
  } else if (hasPerk(tier, "fees.leagueDiscount10")) {
    pct = 10;
    label = "Pro";
  } else {
    // Free user — teaser
    return (
      <span className="inline-flex items-center rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-100">
        Pro saves 10% · Elite 25%
      </span>
    );
  }

  // Same rounding as the server charge: saved = base − charged.
  const savedCents = feeCents - applyLeagueMemberDiscount(feeCents, pct);
  const saved = (savedCents / 100).toFixed(2);
  return (
    <span className="inline-flex items-center rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-100">
      {label} saves RM {saved}
    </span>
  );
}
