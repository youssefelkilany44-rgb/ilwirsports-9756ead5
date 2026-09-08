import { Link, useNavigate } from "@tanstack/react-router";
import { motion } from "framer-motion";
import { DoorOpen, LogIn, Settings, Trophy } from "lucide-react";
import type { Authority } from "@/lib/club-authority";
import { canManageClub, isClubMember } from "@/lib/club-authority";

export interface ClubPrimaryActionProps {
  clubId: string;
  authority: Authority;
  isClosed?: boolean;
  hasPaidPlans?: boolean;
  needsRequest?: boolean;
  joinRequestStatus?: "pending" | "approved" | "declined" | null;
  busy?: boolean;
  onRetry?: () => void;
  onToggleMembership?: () => void;
  onRequestOpen?: () => void;
  onWithdrawRequest?: () => void;
  onFeeSheetOpen?: () => void;
}

/**
 * Contract C1 — Primary Action on Club Detail Surface.
 * Exactly one primary action renders. First matching row in priority table wins:
 * 0. Authority indeterminate: no primary CTA, Retry secondary
 * 1. Authority owner: Enter club room (primary) + Manage club (secondary)
 * 2. Authority admin: Enter club room (primary) + Manage club (secondary)
 * 3. Authority member: Enter club room (primary) + Leave (secondary)
 * 4. Closed / not recruiting: Closed (disabled)
 * 5. Join request pending: Requested (disabled) + Withdraw
 * 6. Community + active paid plan: View membership
 * 7. join_policy = 'request': Request to join
 * 8. Free admission open: Join free
 */
export function ClubPrimaryAction({
  clubId,
  authority,
  isClosed = false,
  hasPaidPlans = false,
  needsRequest = false,
  joinRequestStatus = null,
  busy = false,
  onRetry,
  onToggleMembership,
  onRequestOpen,
  onWithdrawRequest,
  onFeeSheetOpen,
}: ClubPrimaryActionProps) {
  const nav = useNavigate();
  const isIndeterminate = authority === "indeterminate";
  const isOwner = authority === "owner";
  const isAdmin = canManageClub(authority);
  const isMember = isClubMember(authority);
  const isPending = joinRequestStatus === "pending";

  // Priority 0: Indeterminate authority
  if (isIndeterminate) {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-mist/30 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-mist hover:text-pearl transition-colors"
      >
        Retry
      </button>
    );
  }

  // Priority 1-3: Owner, Admin, Member
  if (isMember) {
    return (
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        <motion.button
          type="button"
          onClick={() => nav({ to: "/clubs/$clubId/room", params: { clubId } })}
          whileTap={{ scale: 0.96 }}
          transition={{ type: "spring", duration: 0.3, bounce: 0 }}
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
        >
          <DoorOpen className="h-3.5 w-3.5" />
          Enter club room
        </motion.button>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <>
              <Link
                to="/leagues/new"
                search={{ clubId, clubIdInvalid: false }}
                data-testid="header-create-competition-link"
                className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow hover:underline underline-offset-4"
              >
                <Trophy className="h-3 w-3" />
                Create competition
              </Link>
              <Link
                to="/clubs/$clubId/manage"
                params={{ clubId }}
                className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.18em] text-gold hover:underline underline-offset-4"
              >
                <Settings className="h-3 w-3" />
                Manage club
              </Link>
            </>
          )}
          {!isOwner && (
            <button
              type="button"
              onClick={onToggleMembership}
              disabled={busy}
              className="text-[10px] uppercase tracking-[0.18em] text-mist underline-offset-4 hover:text-pearl hover:underline disabled:opacity-50"
            >
              Leave
            </button>
          )}
        </div>
      </div>
    );
  }

  // Priority 4: Closed / Not Recruiting
  if (isClosed) {
    return (
      <motion.button
        type="button"
        disabled
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-mist opacity-50 cursor-not-allowed"
      >
        {"Recruiting closed"}
      </motion.button>
    );
  }

  // Priority 5: Request Pending
  if (isPending) {
    return (
      <div className="flex shrink-0 flex-col items-end gap-1">
        <motion.button
          type="button"
          disabled
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-mist opacity-70 cursor-not-allowed"
        >
          {"Requested"}
        </motion.button>
        {onWithdrawRequest && (
          <button
            type="button"
            onClick={onWithdrawRequest}
            disabled={busy}
            className="text-[10px] uppercase tracking-[0.18em] text-mist underline-offset-4 hover:text-pearl hover:underline disabled:opacity-50"
          >
            Withdraw
          </button>
        )}
      </div>
    );
  }

  // Priority 6: Community + Paid Plan
  if (hasPaidPlans) {
    return (
      <motion.button
        type="button"
        onClick={onFeeSheetOpen ?? onToggleMembership}
        disabled={busy}
        whileTap={{ scale: 0.96 }}
        transition={{ type: "spring", duration: 0.3, bounce: 0 }}
        className="relative overflow-hidden inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-gold shadow-[0_0_24px_-8px_oklch(0.78_0.12_82/0.5)] disabled:opacity-50"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-gold/30 to-transparent motion-safe:animate-[ilwir-premium-shimmer_2.6s_ease-in-out_infinite] motion-reduce:hidden"
        />
        <LogIn className="relative h-3.5 w-3.5" />
        <span className="relative">View membership</span>
      </motion.button>
    );
  }

  // Priority 7: Request to Join
  if (needsRequest) {
    return (
      <motion.button
        type="button"
        onClick={onRequestOpen ?? onToggleMembership}
        disabled={busy}
        whileTap={{ scale: 0.96 }}
        transition={{ type: "spring", duration: 0.3, bounce: 0 }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
      >
        <LogIn className="h-3.5 w-3.5" />
        Request to join
      </motion.button>
    );
  }

  // Priority 8: Free Admission Open
  return (
    <motion.button
      type="button"
      onClick={onToggleMembership}
      disabled={busy}
      whileTap={{ scale: 0.96 }}
      transition={{ type: "spring", duration: 0.3, bounce: 0 }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
    >
      <LogIn className="h-3.5 w-3.5" />
      Join free
    </motion.button>
  );
}
