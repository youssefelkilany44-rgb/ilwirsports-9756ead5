/**
 * MEM-5 — Tournament/league member fee discount label.
 *
 * Reads the current user's tier and renders an inline "Members save …"
 * pill next to the fee. Pure presentation; the actual discount is applied
 * at the payment step (Pro 10% / Elite 25%). Free users see nothing.
 */
import { useMembership } from "@/hooks/use-membership";
import { hasPerk } from "@/lib/membership-perks";

export function MemberFeeDiscount({ feeCents }: { feeCents: number }) {
  const { tier, isLoading, isResolved, isError } = useMembership();
  if (isLoading || isError || !isResolved || !tier || !feeCents) return null;

  // Show what the active discount IS for current member; otherwise teaser for free.
  let pct = 0;
  let label = "";
  if (hasPerk(tier, "fees.discount25")) {
    pct = 25;
    label = "Elite";
  } else if (hasPerk(tier, "fees.discount10")) {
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

  const savedCents = Math.round((feeCents * pct) / 100);
  const saved = (savedCents / 100).toFixed(2);
  return (
    <span className="inline-flex items-center rounded-full border border-emerald-400/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-100">
      {label} saves RM {saved}
    </span>
  );
}
