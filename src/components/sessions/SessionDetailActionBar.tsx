import { Link } from "@tanstack/react-router";
import { Loader2, Lock, ScanLine, Trash2 } from "lucide-react";
import { PremiumButton } from "@/components/ui/ilwir";
import { StickyBottomLayout } from "@/components/layout/StickyBottomLayout";
import { AccessTimeline } from "@/components/sessions/AccessTimeline";
import { evaluateSessionAccess } from "@/lib/session-access";
import { resolveSessionAccessGate } from "@/lib/session-access-gate";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { directJoinCtaLabel } from "@/lib/session-cta";
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";
import { sessionJoinPrice } from "@/lib/sessions/join-price";
import { formatSessionRangeLong } from "@/lib/format-datetime";
import { useI18n } from "@/lib/i18n";

/**
 * Bottom action bar for /sessions/$sessionId.
 *
 * Extracted verbatim from the route on 2026-09-16 (Spec 012 Phase 8 route
 * recovery). Behaviour is unchanged except for T085: the route still owns
 * every piece of state and every mutation; this component only renders the
 * CTA for the current viewer (past/cancelled notice, host controls, leave,
 * request access, invite-required, locked, checking, or direct join).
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
  /** True when the viewer has a `kicked` participant row: show a disabled
   * "Removed by host" state instead of a Join CTA that can only fail. */
  removedByHost?: boolean;
  joinedCount: number | null;
  acting: boolean;
  accessState: { isClubMember?: boolean; hasInvite?: boolean } | null | undefined;
  /**
   * T085 — liveness of the `session-access-state` probe. Defaults keep the
   * historical behaviour (data presence only) when a caller omits them.
   */
  accessLoading?: boolean;
  accessError?: boolean;
  myReqStatus: SessionAccessRequestStatus | undefined;
  onCancelSession: () => void;
  onLeave: () => void;
  onRequestAccess: () => void;
  onCancelRequest: () => void;
  /** Opens the pre-join dua modal (the route confirms and then calls join). */
  onJoinIntent: () => void;
  /**
   * F66: the session's package ladder, when it has one. On a split-halves session `fee_cents` is
   * the FULL package price by design (the QR attestation binds it), so printing it as a flat
   * per-person cost tells a player the session costs the most it can cost. Optional: without it
   * the bar keeps the old line, and a session row that already carries `split_halves` is read too.
   */
  splitHalves?: SplitHalvesConfig | null;
};

export function SessionDetailActionBar({
  session,
  sessionId,
  meId,
  isHost,
  isPastSession,
  end,
  myPart,
  removedByHost = false,
  joinedCount,
  acting,
  accessState,
  accessLoading = false,
  accessError = false,
  myReqStatus,
  onCancelSession,
  onLeave,
  onRequestAccess,
  onCancelRequest,
  onJoinIntent,
  splitHalves = null,
}: SessionDetailActionBarProps) {
  const s = session;
  const { t, locale } = useI18n();
  // F66: one decision, shared with the share sheet and the card. See lib/sessions/join-price.ts.
  const joinPrice = sessionJoinPrice({
    fee_cents: s?.fee_cents ?? 0,
    currency: s?.currency ?? "MYR",
    split_halves: splitHalves ?? (s?.split_halves ?? null),
  });
  /**
   * F66 copy with a self-healing fallback. `t` returns the key itself when no dictionary has it,
   * and it cannot interpolate a plain-string fallback, so a missing translation would print
   * "sdab.costFrom" on the join bar - worse than the bug. This renders the English sentence until
   * the key lands, then switches over on its own.
   * Keys to add: sdab.costFrom = "Join from {amount}", sdab.costFromPick = "pick {packages}".
   */
  const costCopy = (key: string, vars: Record<string, string>, english: string) => {
    const value = t(key, vars);
    if (value && value !== key) return value;
    return english.replace(/\{(\w+)\}/g, (_m, name: string) => vars[name] ?? `{${name}}`);
  };
  return (
    <StickyBottomLayout variant="cta" innerClassName="flex gap-2">
      {isPastSession ? (
        (() => {
          // Past / cancelled: hide all join + leave + chat actions. Detail view
          // stays accessible above; the action bar explains why and shows when
          // the session ended (or was scheduled to end, if cancelled).
          const cancelled = s.status === "cancelled";
          const endLabel = formatSessionRangeLong(s.start_at, end ?? s.start_at, { locale });
          return (
            <div
              role="status"
              aria-label={cancelled ? t("sdab.cancelled") : t("sdab.ended")}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-2xl border border-border/60 bg-card/60 px-4 py-3 text-center"
            >
              <span className="text-xs font-bold uppercase tracking-[0.22em] text-pearl">
                {cancelled ? t("sdab.cancelled") : t("sdab.ended")}
              </span>
              <span className="text-xs text-mist">
                {cancelled
                  ? t("sdab.closedCancelled", { when: endLabel })
                  : t("sdab.closedEnded", { when: endLabel })}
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
            <Trash2 className="h-3.5 w-3.5" /> {t("sdab.cancel")}
          </PremiumButton>
          <Link to="/sessions/$sessionId/scan" params={{ sessionId }} className="flex-1">
            <PremiumButton
              variant="primary"
              size="md"
              className="w-full uppercase tracking-[0.22em]"
            >
              <ScanLine className="h-3.5 w-3.5" /> {t("sdab.scan")}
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
          {myPart.status === "waitlist" ? t("sdab.leaveWaitlist") : t("sdab.leaveSession")}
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
          // T085 — a denial is only honest when the access probe actually
          // returned data. Loading/error/no-data must never present as
          // "Invite required".
          const gate = resolveSessionAccessGate({
            // T085b - the access probe is viewer-scoped. A visitor who has
            // never signed in has no access state to confirm, so the CTA must
            // not wait on it or report it as unknown.
            // `!accessLoading` keeps a signed-in viewer whose probe is still
            // running on the CHECKING path: only a visitor with no user and
            // no probe in flight is genuinely signed out.
            signedOut: !meId && !accessLoading,
            isLoading: accessLoading,
            isError: accessError,
            hasData: accessState != null,
            inviteRequired: !access.allowed && access.reason === "invite_required",
          });
          const blocked = gate === "INVITE_REQUIRED";
          const checking = gate === "CHECKING";
          const accessUnknown = gate === "UNKNOWN";
          const needsApproval =
            access.allowed && (s as any).access === "private" && meId !== s.host_id;
          const lockCopy = sessionLockCopy(s as any, meId === s.host_id ? "host" : "player");
          return (
            <div className="flex flex-1 flex-col gap-1">
              {removedByHost ? (
                <>
                  <PremiumButton
                    variant="ghost"
                    size="md"
                    disabled
                    className="w-full uppercase tracking-[0.22em]"
                  >
                    {t("sdab.removedByHost")}
                  </PremiumButton>
                  <span className="text-center text-xs text-mist">
                    {t("sdab.removedByHostNote")}
                  </span>
                </>
              ) : lockCopy.isBlocked ? (
                <>
                  <PremiumButton
                    variant="ghost"
                    size="md"
                    disabled
                    className="w-full uppercase tracking-[0.22em]"
                  >
                    <Lock className="h-3.5 w-3.5" /> {lockCopy.badge}
                  </PremiumButton>
                  <span className="text-center text-xs text-mist">{lockCopy.description}</span>
                </>
              ) : checking ? (
                <>
                  <PremiumButton
                    variant="ghost"
                    size="md"
                    disabled
                    aria-busy="true"
                    className="w-full uppercase tracking-[0.22em]"
                  >
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("sdab.checking")}
                  </PremiumButton>
                  <span role="status" aria-live="polite" className="text-center text-xs text-mist">
                    {t("sdab.checkingNote")}
                  </span>
                </>
              ) : blocked || needsApproval ? (
                <>
                  {blocked && (
                    <span className="text-center text-xs text-mist">
                      {t("sdab.inviteRequired")}
                    </span>
                  )}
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
                        {t("sdab.withdraw")}
                      </PremiumButton>
                      <span className="text-center text-xs text-mist">{t("sdab.waitingHost")}</span>
                    </>
                  ) : myReqStatus === "rejected" ? (
                    <>
                      <PremiumButton
                        variant="ghost"
                        size="md"
                        disabled
                        className="w-full uppercase tracking-[0.22em]"
                      >
                        {t("sdab.declined")}
                      </PremiumButton>
                      <span className="text-center text-xs text-mist">
                        {t("sdab.hostDeclined")}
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
                        {myReqStatus === "cancelled" ? t("sdab.requestAgain") : t("sdab.requestAccess")}
                      </PremiumButton>
                      {!blocked && (
                        <span className="text-center text-xs text-mist">
                          {t("sdab.privateNote")}
                        </span>
                      )}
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
                    {directJoinCtaLabel({ acting, full: joinedCount !== null && joinedCount >= s.capacity }, t)}
                  </PremiumButton>
                  {joinedCount === null && (
                    <span className="text-center text-xs text-mist">
                      {t("sdab.availUnknown")}
                    </span>
                  )}
                  {accessUnknown ? (
                    <span className="text-center text-xs text-mist">
                      {t("sdab.accessUnknown")}
                    </span>
                  ) : null}
                  {joinPrice.kind === "from" ? (
                    <span className="text-center text-xs text-mist">
                      {costCopy("sdab.costFrom", { amount: joinPrice.amount }, "Join from {amount}")}
                      {" · "}
                      {costCopy(
                        "sdab.costFromPick",
                        { packages: joinPrice.packages },
                        "pick {packages}",
                      )}
                    </span>
                  ) : joinPrice.kind === "single" ? (
                    <span className="text-center text-xs text-mist">
                      {t("sdab.cost", { amount: joinPrice.amount })}
                    </span>
                  ) : null}
                </>
              )}
            </div>
          );
        })()
      )}
    </StickyBottomLayout>
  );
}
