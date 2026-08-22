/**
 * Presentational roster row for the Club console Members tab. Renders a member
 * with their role badge (Captain / Vice-captain / Member) and — for club
 * owners & admins — a promote/demote action wired to updateMemberRole.
 *
 * Kept pure (no data fetching, no auth) so render-level tests can assert the
 * role → action transitions without booting the route or auth stack, mirroring
 * MembershipRow.tsx.
 */
import { Crown, Shield, UserMinus, UserPlus } from "lucide-react";

export type ClubMemberRowData = {
  user_id: string;
  role: string; // "owner" | "admin" | "member"
  profiles?: {
    display_name?: string | null;
    avatar_url?: string | null;
    display_tier?: string | null;
  } | null;
};

function roleLabel(role: string): string {
  if (role === "owner") return "Captain";
  if (role === "admin") return "Vice-captain";
  return "Member";
}

export function ClubMemberRow({
  m,
  canManage,
  isSelf,
  pending = false,
  onPromote,
  onDemote,
}: {
  m: ClubMemberRowData;
  /** Caller is a club owner or admin. */
  canManage: boolean;
  /** This row is the caller's own membership. */
  isSelf: boolean;
  pending?: boolean;
  onPromote: (userId: string) => void;
  onDemote: (userId: string) => void;
}) {
  const name = m.profiles?.display_name?.trim() || "Player";
  const isOwner = m.role === "owner";
  const isAdmin = m.role === "admin";
  // The owner is immutable through this UI, and no one re-roles themselves.
  const showActions = canManage && !isOwner && !isSelf;

  return (
    <li
      data-testid={`club-member-${m.user_id}`}
      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
    >
      <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/20 text-[12px] font-bold text-emerald-glow">
        {name[0]?.toUpperCase() ?? "?"}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-pearl">{name}</p>
        <span
          data-testid={`club-member-role-${m.user_id}`}
          className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-mist"
        >
          {isOwner ? (
            <Crown className="h-3 w-3 text-gold" aria-hidden="true" />
          ) : isAdmin ? (
            <Shield className="h-3 w-3 text-emerald-glow" aria-hidden="true" />
          ) : null}
          {roleLabel(m.role)}
        </span>
      </div>

      {showActions &&
        (isAdmin ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => onDemote(m.user_id)}
            aria-label={`Demote ${name} to member`}
            data-testid={`club-member-demote-${m.user_id}`}
            className="flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-mist disabled:opacity-40"
          >
            <UserMinus className="h-3 w-3" aria-hidden="true" /> Demote
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() => onPromote(m.user_id)}
            aria-label={`Promote ${name} to vice-captain`}
            data-testid={`club-member-promote-${m.user_id}`}
            className="flex items-center gap-1 rounded-full bg-gradient-emerald px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft disabled:opacity-40"
          >
            <UserPlus className="h-3 w-3" aria-hidden="true" /> Promote
          </button>
        ))}
    </li>
  );
}
