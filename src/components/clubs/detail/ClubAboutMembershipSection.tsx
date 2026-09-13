import { Sparkles, ShieldCheck, Users } from "lucide-react";
import { SectionStateView } from "./SectionStateView";
import { formatPriceCents } from "@/lib/store-pricing";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";

export interface ClubMembershipPlanItem {
  id: string;
  name: string;
  fee_cents: number;
  currency: string;
  period: string;
}

export interface ClubAboutMembershipSectionProps {
  plans?: ClubMembershipPlanItem[];
  joinPolicy: "open" | "request" | "closed";
  memberCount?: number | null;
  state: SectionState;
  reason?: UnavailableReason;
  onRetry?: () => void;
}

function periodSuffix(period: string): string {
  const p = period.toLowerCase();
  if (p.includes("month")) return "/month";
  if (p.includes("year") || p.includes("annual")) return "/year";
  if (p.includes("week")) return "/week";
  if (p.includes("day") || p.includes("session")) return `/${p}`;
  return `/${period.toLowerCase()}`;
}

function joinPolicyLabel(joinPolicy: "open" | "request" | "closed"): string {
  if (joinPolicy === "open") return "Free to join";
  if (joinPolicy === "request") return "Request required";
  return "Currently closed";
}

/**
 * Section 17 — About & Membership.
 * Paid plans render as priced tiers; no plans renders an honest open
 * community card (never a fabricated price).
 */
export function ClubAboutMembershipSection({
  plans,
  joinPolicy,
  memberCount,
  state,
  reason,
  onRetry,
}: ClubAboutMembershipSectionProps) {
  const hasPlans = !!plans && plans.length > 0;
  const cheapestId = hasPlans
    ? [...plans!].sort((a, b) => a.fee_cents - b.fee_cents)[0].id
    : null;

  return (
    <SectionStateView
      title="About & Membership"
      state={state}
      reason={reason}
      onRetry={onRetry}
    >
      {hasPlans ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {plans!.map((plan) => {
            const cheapest = plan.id === cheapestId;
            return (
              <li
                key={plan.id}
                className={`rounded-2xl border p-4 ${
                  cheapest
                    ? "border-gold/40 bg-gold/5"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex items-center gap-2">
                  {cheapest ? (
                    <Sparkles className="h-4 w-4 shrink-0 text-gold" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-glow" />
                  )}
                  <p className="truncate text-sm font-bold text-pearl">
                    {plan.name}
                  </p>
                </div>
                <p className="mt-2 text-sm font-bold text-pearl">
                  {formatPriceCents(plan.fee_cents, plan.currency)}
                  <span className="ml-0.5 text-[11px] font-semibold text-mist">
                    {periodSuffix(plan.period)}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-glow/10 text-emerald-glow">
              <Users className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-pearl">
                Open community — free to join
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-glow/30 bg-emerald-glow/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                  <ShieldCheck className="h-3 w-3" />
                  {joinPolicyLabel(joinPolicy)}
                </span>
                {typeof memberCount === "number" && (
                  <span className="text-[11px] text-mist">
                    {memberCount} {memberCount === 1 ? "member" : "members"}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </SectionStateView>
  );
}
