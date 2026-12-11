/**
 * TeamSheetDrawer — bottom drawer listing session_teams (name/color),
 * players by display_name, captains, and read-only mirror for spectators.
 * Spec 028 T066 (FR-028-042).
 */
import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Shield, Crown } from "lucide-react";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { useAuth } from "@/lib/auth";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import type { ServerTeamSheetPlayer, ServerTeamSheetTeam } from "@/lib/lineup/lineup-types";
import { useI18n } from "@/lib/i18n";

export type TeamSheetPlayer = ServerTeamSheetPlayer;
export type TeamSheetTeam = ServerTeamSheetTeam;

export type TeamSheetDrawerProps = {
  sessionId: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  /** Optional read-only spectator flag */
  isSpectator?: boolean;
};

export function TeamSheetDrawer({
  sessionId,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
  trigger,
  isSpectator = true,
}: TeamSheetDrawerProps) {
  const { t } = useI18n();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const { user } = useAuth();
  const viewerId = user?.id ?? null;
  const queryClient = useQueryClient();

  const {
    data: teamsData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["session-team-sheets", sessionId, viewerId],
    queryFn: async (): Promise<TeamSheetTeam[]> => {
      const mod = await import("@/lib/lineup/lineup.functions");
      if (viewerId) {
        const res = await mod.getSessionTeamSheets({ data: { session_id: sessionId } });
        if (!res?.ok || !Array.isArray(res.teams)) throw new Error("TEAM_SHEET_READ_FAILED");
        return res.teams;
      }
      const res = await mod.getPublicSessionTeamSheets({ data: { session_id: sessionId } });
      if (!res?.ok || !Array.isArray(res.teams)) throw new Error("TEAM_SHEET_READ_FAILED");
      return res.teams;
    },
    enabled: open && Boolean(sessionId),
    staleTime: 0,
    retry: false,
    // Fixture rows are not readable through realtime by every spectator.
    // Poll only while the drawer is open; errors remain visible until retry.
    refetchInterval: (query) => (open && query.state.status !== "error" ? 2_000 : false),
  });

  useEffect(() => {
    if (!open || !sessionId) return;
    const reconcile = () => {
      void queryClient.invalidateQueries({ queryKey: ["session-team-sheets", sessionId] });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") reconcile();
    };
    document.addEventListener("visibilitychange", onVisible);

    const stop = viewerId
      ? createSafeChannel(
          `team-sheets-${sessionId}-${viewerId}`,
          (channel) => {
            for (const table of [
              "session_fixtures",
              "session_teams",
              "session_team_members",
              "session_participants",
              "session_lineup_spots",
              "session_lineup_settings",
            ]) {
              channel.on(
                "postgres_changes",
                { event: "*", schema: "public", table, filter: `session_id=eq.${sessionId}` },
                reconcile,
              );
            }
          },
          (status) => {
            if (status === "SUBSCRIBED") reconcile();
          },
        )
      : undefined;

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      stop?.();
    };
  }, [open, sessionId, viewerId, queryClient]);

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      {trigger && <DrawerTrigger asChild>{trigger}</DrawerTrigger>}
      <DrawerContent className="max-h-[85vh] border-white/10 bg-onyx text-pearl">
        <div className="mx-auto w-full max-w-lg p-5">
          <DrawerHeader className="px-0 pb-4 text-left">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-glow" />
              <DrawerTitle className="font-display text-lg font-bold text-pearl">
                Team Sheets
              </DrawerTitle>
            </div>
            <DrawerDescription className="text-xs text-mist">
              {isSpectator
                ? "Live spectator team sheet mirror. Read-only."
                : "Official team rosters and captain assignments."}
            </DrawerDescription>
          </DrawerHeader>

          {isLoading ? (
            <div className="space-y-3 py-6 text-center text-sm text-mist" role="status">
              <p>Loading team sheets…</p>
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-mist"
            >
              <p>{t("sd.teamSheet.loadError")}</p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="mt-3 min-h-11 rounded-xl border border-white/20 px-4 font-semibold text-pearl focus-visible:ring-2 focus-visible:ring-emerald-glow"
              >
                Try again
              </button>
            </div>
          ) : !teamsData || teamsData.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-mist">
              <Shield className="mx-auto mb-2 h-6 w-6 text-mist opacity-40" />
              <p>{t("sd.teamSheet.empty")}</p>
            </div>
          ) : (
            <div className="max-h-[50vh] space-y-6 overflow-y-auto pr-1">
              {teamsData.map((team) => (
                <div
                  key={team.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 shadow-sm"
                  data-team-sheet={team.teamIndex}
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: team.color }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-sm font-bold text-pearl">{team.name}</h3>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
                      {team.players.length} {team.players.length === 1 ? "Player" : "Players"}
                    </span>
                  </div>

                  <ul className="mt-3 space-y-2">
                    {team.players.map((p) => (
                      <li key={p.userId} className="flex items-center justify-between py-1 text-xs">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="truncate font-semibold text-pearl">{p.displayName}</span>
                          {p.isCaptain && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-gold"
                              title={t("sd.teamSheet.captainTitle")}
                            >
                              <Crown className="h-2.5 w-2.5" />
                              Capt
                            </span>
                          )}
                          {p.isBench && (
                            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-mist">
                              SUB
                            </span>
                          )}
                        </div>
                        {p.slotKey && p.slotKey !== "SUB" && (
                          <span className="shrink-0 whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
                            {p.slotKey}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <DrawerFooter className="px-0 pt-4">
            <DrawerClose asChild>
              <button
                type="button"
                className="min-h-11 w-full rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-xs font-bold uppercase tracking-[0.18em] text-mist transition hover:bg-white/[0.08] hover:text-pearl active:scale-[0.98]"
              >
                Close
              </button>
            </DrawerClose>
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
