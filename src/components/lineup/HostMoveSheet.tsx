/**
 * Spec 023 SB-23: the host move sheet. Opened from the Move action on a filled pitch token.
 *
 * Targets are the empty slots of the formation on the chosen team. The server refuses an occupied slot
 * (SLOT_TAKEN) and never swaps, so occupied slots are not offered. The move call is
 * hostMoveLineupSpot (the server re-checks host or admin). The player is notified by the server; this
 * sheet adds no second notification.
 *
 * It is a real dialog: role=dialog, labelled, Escape closes, Tab stays inside, focus returns to the
 * element that was focused before it opened, and results go to an aria-live region.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight } from "lucide-react";
import { PremiumButton } from "@/components/ui/ilwir";
import { LineupTeamTabs } from "@/components/lineup/LineupTeamTabs";
import type { LineupView } from "@/components/lineup/types";
import { formationsFor } from "@/lib/lineup/formations";
import { useI18n } from "@/lib/i18n";

export type HostMovePlayer = {
  userId: string;
  displayName: string;
  /** Current position. Both null for a joined player who holds no spot yet (host places them). */
  teamIndex: number | null;
  slot: string | null;
};

export type HostMoveSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  view: LineupView;
  player: HostMovePlayer | null;
  /** Called once the server confirms the move. */
  onMoved: () => void;
  /** Called after SLOT_TAKEN so the page refetches the lineup and shows the current spots. */
  onRefresh: () => void;
};

const REFUSAL_KEYS: Record<string, string> = {
  SLOT_TAKEN: "sessions.lineup.host.refused.SLOT_TAKEN",
  SESSION_ENDED: "sessions.lineup.host.refused.SESSION_ENDED",
  NOT_HOST: "sessions.lineup.host.refused.NOT_HOST",
  SLOT_UNKNOWN: "sessions.lineup.host.refused.SLOT_UNKNOWN",
  TEAM_OUT_OF_RANGE: "sessions.lineup.host.refused.TEAM_OUT_OF_RANGE",
  LINEUP_DISABLED: "sessions.lineup.host.refused.LINEUP_DISABLED",
};

const FOCUSABLE =
  'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function HostMoveSheet({
  open,
  onOpenChange,
  sessionId,
  view,
  player,
  onMoved,
  onRefresh,
}: HostMoveSheetProps) {
  const { t } = useI18n();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [activeTeam, setActiveTeam] = useState(0);
  const [pick, setPick] = useState<{ teamIndex: number; slot: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  // Each time the sheet opens, start on the player's team with no pick.
  useEffect(() => {
    if (!open) return;
    setActiveTeam(player?.teamIndex ?? view.teams[0]?.index ?? 0);
    setPick(null);
    setError(null);
    setStatus(null);
    // Reset on open only, so a refetch never clears a pick in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Focus the dialog when it opens, and return focus to the previously focused element on close.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    return () => previous?.focus?.();
  }, [open]);

  if (!open || !player) return null;

  const formation = formationsFor(view.sport, view.format).find((f) => f.name === view.formation);
  const slots = formation?.slots ?? [];
  const takenKeys = new Set(
    view.spots.filter((s) => s.teamIndex === activeTeam && s.slot !== "SUB").map((s) => s.slot),
  );
  const benchCount = view.spots.filter(
    (s) => s.teamIndex === activeTeam && s.slot === "SUB",
  ).length;
  const benchCap = view.positionLimits.SUB ?? null;
  const benchFull = benchCap !== null && benchCount >= benchCap;
  const alreadyOnActiveBench = player.teamIndex === activeTeam && player.slot === "SUB";
  const slotLabelOf = (slotKey: string) =>
    slotKey === "SUB" ? "Bench" : (slots.find((slot) => slot.key === slotKey)?.label ?? slotKey);
  const teamName = (index: number) =>
    view.teams.find((team) => team.index === index)?.name ??
    t("sessions.lineup.teamFallback", { n: index + 1 });
  // A target is an empty formation slot. The player's own slot is not a target.
  const isTarget = (slotKey: string) =>
    !takenKeys.has(slotKey) && !(player.teamIndex === activeTeam && player.slot === slotKey);
  const targets = slots.filter((slot) => isTarget(slot.key));

  async function confirm() {
    if (!pick || busy || !player) return;
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const { hostMoveLineupSpot } = await import("@/lib/lineup/lineup.functions");
      const r = await hostMoveLineupSpot({
        data: {
          session_id: sessionId,
          user_id: player.userId,
          team_index: pick.teamIndex,
          slot: pick.slot,
        },
      });
      if (r?.ok) {
        const label = slotLabelOf(pick.slot);
        setStatus(t("sessions.lineup.host.moved", { name: player.displayName, slot: label }));
        onMoved();
        onOpenChange(false);
        return;
      }
      const key = r?.code ? REFUSAL_KEYS[r.code] : undefined;
      setError(key ? t(key) : t("sessions.lineup.host.refused.generic"));
      if (r?.code === "SLOT_TAKEN") {
        setPick(null);
        onRefresh?.();
      }
    } catch {
      setError(t("sessions.lineup.host.refused.generic"));
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onOpenChange(false);
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    // Keep Tab inside the dialog: wrap from the last focusable to the first and back.
    const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const current = document.activeElement as HTMLElement | null;
    if (event.shiftKey && (current === first || current === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const selectedLabel = pick
    ? t("sessions.lineup.host.targetLabel", {
        slot: slotLabelOf(pick.slot),
        team: teamName(pick.teamIndex),
      })
    : "";

  return (
    <div className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-onyx/80 backdrop-blur-md sm:items-center">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("sessions.lineup.host.moveLabel", { name: player.displayName })}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[var(--border-active-emerald)] bg-card p-5 outline-none sm:rounded-3xl"
      >
        <p className="text-[10px] uppercase tracking-[0.25em] text-mist">
          {t("sessions.lineup.heading")}
        </p>
        <h2 className="mt-1 font-display text-lg text-pearl">
          {t("sessions.lineup.host.sheetTitle")}
        </h2>
        <p className="mt-2 text-sm text-mist">
          {player.teamIndex === null || player.slot === null
            ? t("sessions.lineup.host.detailUnplaced", { name: player.displayName })
            : t("sessions.lineup.host.detail", {
                name: player.displayName,
                slot: slotLabelOf(player.slot),
                team: teamName(player.teamIndex),
              })}
        </p>

        {/* From → to, stated plainly. The server never swaps, so saying so here
            stops the host hunting for a swap control that does not exist. */}
        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-border bg-background/40 p-3">
          <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">From</p>
            <p className="mt-0.5 truncate text-sm font-semibold text-pearl">
              {player.teamIndex === null || player.slot === null
                ? t("sessions.lineup.host.unplaced")
                : `${teamName(player.teamIndex)} · ${slotLabelOf(player.slot)}`}
            </p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-gold" aria-hidden />
          <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-mist">To</p>
            <p
              className={`mt-0.5 truncate text-sm font-semibold ${
                pick ? "text-emerald-glow" : "text-mist"
              }`}
            >
              {pick
                ? `${teamName(pick.teamIndex)} · ${slotLabelOf(pick.slot)}`
                : "Pick an empty slot"}
            </p>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-mist">
          This moves one player into an empty slot — it does not swap two players. To swap, move one
          of them to the bench first.
        </p>

        <div className="mt-4 space-y-4">
          <LineupTeamTabs
            teams={view.teams}
            active={activeTeam}
            onChange={(teamIndex) => {
              setActiveTeam(teamIndex);
              setPick(null);
              setError(null);
            }}
          />

          <fieldset className="space-y-2">
            <legend className="text-[10px] uppercase tracking-[0.25em] text-mist">
              {t("sessions.lineup.host.targetsTitle")}
            </legend>
            {targets.length === 0 && (alreadyOnActiveBench || benchFull) ? (
              <p className="text-sm text-mist">{t("sessions.lineup.host.noTargets")}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {targets.map((slot) => {
                  const selected = pick?.teamIndex === activeTeam && pick.slot === slot.key;
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      aria-pressed={selected}
                      aria-label={t("sessions.lineup.host.targetLabel", {
                        slot: slot.label,
                        team: teamName(activeTeam),
                      })}
                      onClick={() => {
                        setPick({ teamIndex: activeTeam, slot: slot.key });
                        setError(null);
                      }}
                      className={`min-h-11 rounded-2xl border px-3 py-2 text-sm font-semibold motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow ${
                        selected
                          ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                          : "border-border text-pearl"
                      }`}
                    >
                      {slot.label}
                    </button>
                  );
                })}
                {!alreadyOnActiveBench &&
                  (benchFull ? (
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="min-h-11 rounded-2xl border border-border/60 px-3 py-2 text-xs font-semibold text-mist disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {`Bench full (${benchCount}/${benchCap})`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={pick?.teamIndex === activeTeam && pick.slot === "SUB"}
                      aria-label={t("sessions.lineup.host.targetLabel", {
                        slot: "Bench",
                        team: teamName(activeTeam),
                      })}
                      onClick={() => {
                        setPick({ teamIndex: activeTeam, slot: "SUB" });
                        setError(null);
                      }}
                      className={`min-h-11 rounded-2xl border px-3 py-2 text-sm font-semibold motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow ${
                        pick?.teamIndex === activeTeam && pick.slot === "SUB"
                          ? "border-emerald-core bg-emerald-core/15 text-emerald-glow"
                          : "border-border text-pearl"
                      }`}
                    >
                      Move to bench
                    </button>
                  ))}
              </div>
            )}
          </fieldset>

          <div aria-live="polite" className="space-y-1">
            {selectedLabel && <p className="text-xs text-mist">{selectedLabel}</p>}
            {status && <p className="text-sm text-emerald-glow">{status}</p>}
          </div>

          {error && (
            <p role="alert" className="text-sm text-gold">
              {error}
            </p>
          )}

          <div className="grid gap-2">
            <PremiumButton
              variant="primary"
              size="lg"
              loading={busy}
              disabled={!pick || busy}
              onClick={() => void confirm()}
              className="w-full uppercase tracking-[0.22em]"
            >
              {busy ? t("sessions.lineup.host.confirming") : t("sessions.lineup.host.confirm")}
            </PremiumButton>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="min-h-11 w-full rounded-full text-sm font-semibold text-mist transition-colors hover:text-pearl"
            >
              {t("sessions.lineup.host.close")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
