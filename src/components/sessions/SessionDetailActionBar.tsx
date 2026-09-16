import { Link } from "@tanstack/react-router";
import { Lock, ScanLine, Trash2 } from "lucide-react";
import { PremiumButton } from "@/components/ui/ilwir";
import { StickyBottomLayout } from "@/components/layout/StickyBottomLayout";
import { AccessTimeline } from "@/components/sessions/AccessTimeline";
import { evaluateSessionAccess } from "@/lib/session-access";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { directJoinCtaLabel } from "@/lib/session-cta";
import { formatSessionRangeLong } from "@/lib/format-datetime";

/**
 * Bottom action bar for /sessions/$sessionId.
 *
 * Extracted verbatim from the route on 2026-09-16 (Spec 012 Phase 8 route
 * recovery). Behaviour is unchanged: the route still owns every piece of
 * state and every mutation; this component only renders the CTA for the
 * current viewer (past/cancelled notice, host controls, leave, request
 * access, invite-required, locked, or direct join).
 */
export type SessionAccessRequestStatus = "pending" | "approved" | "rejected" | "cancelled";

export type SessionDetailActionBarProps = {
  session: any;
  sessionId: string;
  meId: string | null;
  isHost: boolean;
  isPastSession: boolean;
  /** Resolved end Date, or null when the session has no end_at. */
  end: Date | null;
  myPart: any | undefined;
  joinedCount: number;
  acting: boolean;
  accessState: { isClubMember?: boolean; hasInvite?: boolean } | null | undefined;
  myReqStatus: SessionAccessRequestStatus | undefined;
  onCancelSession: () => void;
  onLeave: () => void;
  onRequestAccess: () => void;
  onCancelRequest: () => void;
  /** Opens the pre-join dua modal (the route confirms and then calls join). */
  onJoinIntent: () => void;
};

export function SessionDetailActionBar({
  session,
  sessionId,
  meId,
  isHost,
  isPastSession,
  end,
  myPart,
  joinedCount,
  acting,
  accessState,
  myReqStatus,
  onCancelSession,
  onLeave,
  onRequestAccess,
  onCancelRequest,
  onJoinIntent,
}: SessionDetailActionBarProps) {
  const s = session;
  return (
    <StickyBottomLayout variant="cta" innerClassName="flex gap-2">
      {isPastSession ? (
        (() => {
          // Past / cancelled: hide all join + leave + chat actions. Detail view
          // stays accessible above; the action bar explains why and shows when
          // the session ended (or was scheduled to end, if cancelled).
          const cancelled = s.status === "cancelled";
          const endLabel = formatSessionRangeLong(s.start_at, end ?? s.start_at);
          return (
            <div
              role="status"
              aria-label={cancelled ? "Session cancelled" : "Session ended"}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl border border-border/60 bg-card/60 px-4 py-3 text-center"
            >
              <span className="text-[11px] font-bold uppercase tracking-[0.22em] text-pearl">
                {cancelled ? "Session cancelled" : "Session ended"}
              </span>
              <span className="text-[11px] text-mist">
                {cancelled
                  ? `Joining and chat are closed. Originally ${endLabel}.`
                  : `Joining and chat are closed. Ended ${endLabel}.`}
              </span>
            </div>
          );
        })()
      ) : isHost ? (
        <>
          <PremiumButton
            variant="danger"
            size="md"
            onClick={onCancelSession}
            disabled={acting || s.status === "cancelled"}
            className="flex-1 uppercase tracking-[0.22em]"
          >
            <Trash2 className="h-3.5 w-3.5" /> Cancel
          </PremiumButton>
          <Link to="/sessions/$sessionId/scan" params={{ sessionId }} className="flex-1">
            <PremiumButton
              variant="primary"
              size="md"
              className="w-full uppercase tracking-[0.22em]"
            >
              <ScanLine className="h-3.5 w-3.5" /> SCAN QR
            </PremiumButton>
          </Link>
        </>
      ) : myPart ? (
        <PremiumButton
          variant="ghost"
          size="md"
          onClick={onLeave}
          loading={acting}
          disabled={acting}
          className="flex-1 uppercase tracking-[0.22em]"
        >
          {myPart.status === "waitlist" ? "Leave waitlist" : "Leave session"}
        </PremiumButton>
      ) : (
        (() => {
          const access = evaluateSessionAccess({
            visibility: s.visibility,
            hostId: s.host_id,
            clubId: s.club_id,
            userId: meId ?? null,
            isClubMember: accessState?.isClubMember ?? false,
            hasInvite: accessState?.hasInvite ?? false,
          });
          const blocked = !access.allowed && access.reason === "invite_required";
          const needsApproval =
            access.allowed && (s as any).access === "private" && meId !== s.host_id;
          const lockCopy = sessionLockCopy(s as any, meId === s.host_id ? "host" : "player");
          return (
            <div className="flex flex-1 flex-col gap-1">
              {lockCopy.isBlocked ? (
                <>
                  <PremiumButton
                    variant="ghost"
                    size="md"
                    disabled
                    className="w-full uppercase tracking-[0.22em]"
                  >
                    <Lock className="h-3.5 w-3.5" /> {lockCopy.badge}
                  </PremiumButton>
                  <span className="text-center text-[11px] text-mist">
                    {lockCopy.description}
                  </span>
                </>
              ) : blocked ? (
                <>
                  <PremiumButton
                    variant="ghost"
                    size="md"
                    disabled
                    className="w-full uppercase tracking-[0.22em]"
                  >
                    Invite required
                  </PremiumButton>
                  <a
                    href={`mailto:?subject=${encodeURIComponent("Request to join: " + s.title)}&body=${encodeURIComponent("Hi, could I get an invite to your session?")}`}
                    className="text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-glow underline-offset-2 hover:underline"
                  >
                    Request access from host
                  </a>
                </>
              ) : needsApproval ? (
                <>
                  <AccessTimeline
                    status={(myReqStatus ?? "none") as any}
                    className="mb-1 self-center"
                  />
                  {myReqStatus === "pending" ? (
                    <>
                      <PremiumButton
                        variant="ghost"
                        size="md"
                        onClick={onCancelRequest}
                        loading={acting}
                        disabled={acting}
                        className="w-full uppercase tracking-[0.22em]"
                      >
                        Withdraw request
                      </PremiumButton>
                      <span className="text-center text-[11px] text-mist">
                        Waiting for the host to approve your request…
                      </span>
                    </>
                  ) : myReqStatus === "rejected" ? (
                    <>
                      <PremiumButton
                        variant="ghost"
                        size="md"
                        disabled
                        className="w-full uppercase tracking-[0.22em]"
                      >
                        Request declined
                      </PremiumButton>
                      <span className="text-center text-[11px] text-mist">
                        The host declined your access request.
                      </span>
                    </>
                  ) : (
                    <>
                      <PremiumButton
                        variant="primary"
                        size="md"
                        onClick={onRequestAccess}
                        loading={acting}
                        disabled={acting || s.status === "cancelled"}
                        className="w-full uppercase tracking-[0.22em]"
                      >
                        {myReqStatus === "cancelled" ? "Request again" : "Request access"}
                      </PremiumButton>
                      <span className="text-center text-[11px] text-mist">
                        Private session — the host approves each player.
                      </span>
                    </>
                  )}
                </>
              ) : (
                <>
                  <PremiumButton
                    variant="primary"
                    size="md"
                    onClick={onJoinIntent}
                    loading={acting}
                    disabled={acting || s.status === "cancelled"}
                    className="w-full uppercase tracking-[0.22em]"
                  >
                    {directJoinCtaLabel({ acting, full: joinedCount >= s.capacity })}
                  </PremiumButton>
                  {s.fee_cents > 0 && (
                    <span className="text-center text-[11px] text-mist">
                      Join cost: {s.currency} {(s.fee_cents / 100).toFixed(2)} per person
                    </span>
                  )}
                </>
              )}
            </div>
          );
        })()
      )}
    </StickyBottomLayout>
  );
}
