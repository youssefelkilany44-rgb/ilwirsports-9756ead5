import { Users, Crown, Shield } from "lucide-react";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { SectionStateView } from "./SectionStateView";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { emptyAction } from "@/lib/club-sections";
import type { Authority } from "@/lib/club-authority";
import type { RosterMember } from "@/lib/club-roster";
import { rosterView } from "@/lib/club-roster";
import { totalMembersLabel } from "@/lib/club-session-fee";

export interface RosterProps {
  clubId: string;
  members: RosterMember[];
  memberCount: number;
  state: SectionState;
  reason?: UnavailableReason;
  authority: Authority;
  onRetry?: () => void;
}

/**
 * FR-011, FR-011a-c, T039, T040 — Roster Component.
 * - Renders full list for members/admins/owners.
 * - Renders count plus captain and vice-captain for visitors (reduced view).
 * - Distinct badges for captain, vice-captain, and admin roles.
 * - Reduced view is a normal ready state, never treated as a failure.
 */
export function Roster({
  clubId,
  members,
  memberCount,
  state,
  reason,
  authority,
  onRetry,
}: RosterProps) {
  const view = rosterView({ members, count: memberCount, authority });
  const action = emptyAction("roster", authority, clubId);

  return (
    <SectionStateView
      title="Crew & Leadership"
      state={state}
      reason={reason}
      emptyTitle="No members yet"
      emptyDescription="Members joining this club will appear here."
      emptyIcon={Users}
      emptyAction={action}
      onRetry={onRetry}
    >
      <div className="space-y-3">
        {view.reduced && (
          <div className="flex items-center justify-between rounded-xl bg-card/60 border border-border px-3.5 py-2 text-xs text-mist">
            <span>Showing club leaders</span>
            <span className="font-semibold text-pearl">{totalMembersLabel(view.count)}</span>
          </div>
        )}

        {view.members.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/30 p-4 text-center text-xs text-mist">
            No roster records available.
          </div>
        ) : (
          <ul className="space-y-2">
            {view.members.map((m) => {
              const roleLower = (m.role ?? "").toLowerCase();
              const isOwnerOrCaptain = roleLower === "owner" || roleLower === "captain";
              const isViceCaptain = roleLower === "vice_captain" || roleLower === "vice-captain";
              const isAdmin = roleLower === "admin";

              return (
                <li
                  key={m.user_id}
                  className={`flex items-center justify-between rounded-2xl border p-3 transition-colors ${
                    isOwnerOrCaptain
                      ? "border-gold/30 bg-gold/5"
                      : isViceCaptain || isAdmin
                        ? "border-emerald-glow/30 bg-emerald-glow/5"
                        : "border-border bg-card"
                  }`}
                >
                  <PlayerChip
                    userId={m.user_id}
                    displayName={m.profiles?.display_name ?? "Player"}
                    avatarUrl={m.profiles?.avatar_url}
                    tier={(m.profiles as any)?.display_tier}
                    size="md"
                    subline={
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {isOwnerOrCaptain && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-gold/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-gold">
                            <Crown className="h-2.5 w-2.5" />
                            {m.role ?? "Captain"}
                          </span>
                        )}
                        {isViceCaptain && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-glow/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                            <Shield className="h-2.5 w-2.5" />
                            Vice Captain
                          </span>
                        )}
                        {isAdmin && !isOwnerOrCaptain && !isViceCaptain && (
                          <span className="rounded-full bg-pearl/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-pearl/80">
                            Admin
                          </span>
                        )}
                        {!isOwnerOrCaptain && !isViceCaptain && !isAdmin && (
                          <span className="text-[10px] uppercase tracking-[0.2em] text-mist">
                            {m.role ?? "Member"}
                          </span>
                        )}
                      </div>
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </SectionStateView>
  );
}
