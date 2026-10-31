/**
 * TeamSheetDrawer — bottom drawer listing session_teams (name/color),
 * players by display_name, captains, and read-only mirror for spectators.
 * Spec 028 T066 (FR-028-042).
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { supabase } from "@/integrations/supabase/client";

export type TeamSheetPlayer = {
  userId: string;
  displayName: string;
  username?: string | null;
  avatarUrl?: string | null;
  isCaptain?: boolean;
  isBench?: boolean;
  slotKey?: string | null;
};

export type TeamSheetTeam = {
  id: string;
  teamIndex: number;
  name: string;
  color: string;
  captainUserId?: string | null;
  players: TeamSheetPlayer[];
};

export type TeamSheetDrawerProps = {
  sessionId: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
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
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;

  const { data: teamsData, isLoading } = useQuery({
    queryKey: ["session-team-sheets", sessionId],
    queryFn: async (): Promise<TeamSheetTeam[]> => {
      // 1. Fetch teams
      const { data: teams, error: teamsError } = await supabase
        .from("session_teams")
        .select("id, session_id, team_index, team_name, team_color, captain_user_id")
        .eq("session_id", sessionId)
        .order("team_index", { ascending: true });

      if (teamsError) {
        console.warn("Failed to load session_teams", teamsError);
      }

      // 2. Fetch team members with profiles
      const { data: members } = await supabase
        .from("session_team_members")
        .select("user_id, team_id, is_bench, profiles(id, display_name, username, avatar_url)")
        .eq("session_id", sessionId);

      // 3. Fallback: lineup spots with profiles
      const { data: lineupSpots } = await supabase
        .from("session_lineup_spots")
        .select("user_id, team_index, slot_key, profiles(id, display_name, username, avatar_url)")
        .eq("session_id", sessionId);

      // If no session_teams exist yet, check if lineup spots have teams
      if (!teams || teams.length === 0) {
        if (!lineupSpots || lineupSpots.length === 0) return [];
        // Derive teams from lineup spots
        const indices = Array.from(new Set(lineupSpots.map((s) => s.team_index))).sort();
        return indices.map((idx) => {
          const spots = lineupSpots.filter((s) => s.team_index === idx);
          return {
            id: `derived-team-${idx}`,
            teamIndex: idx,
            name: `Team ${String.fromCharCode(65 + idx)}`,
            color: idx === 0 ? "#10b981" : "#f59e0b",
            captainUserId: null,
            players: spots.map((s: any) => ({
              userId: s.user_id,
              displayName: s.profiles?.display_name || s.profiles?.username || "Player",
              username: s.profiles?.username ?? null,
              avatarUrl: s.profiles?.avatar_url ?? null,
              isCaptain: false,
              isBench: s.slot_key === "SUB",
              slotKey: s.slot_key,
            })),
          };
        });
      }

      // Map members to teams
      return teams.map((t: any) => {
        const teamMembers = (members || []).filter((m: any) => m.team_id === t.id);
        const teamLineup = (lineupSpots || []).filter((s: any) => s.team_index === t.team_index);

        const playerMap = new Map<string, TeamSheetPlayer>();

        for (const m of teamMembers as any[]) {
          const profile = m.profiles;
          playerMap.set(m.user_id, {
            userId: m.user_id,
            displayName: profile?.display_name || profile?.username || "Player",
            username: profile?.username ?? null,
            avatarUrl: profile?.avatar_url ?? null,
            isCaptain: t.captain_user_id === m.user_id,
            isBench: Boolean(m.is_bench),
          });
        }

        // Overlay lineup spots if members table is sparse
        for (const s of teamLineup as any[]) {
          if (!playerMap.has(s.user_id)) {
            const profile = s.profiles;
            playerMap.set(s.user_id, {
              userId: s.user_id,
              displayName: profile?.display_name || profile?.username || "Player",
              username: profile?.username ?? null,
              avatarUrl: profile?.avatar_url ?? null,
              isCaptain: t.captain_user_id === s.user_id,
              isBench: s.slot_key === "SUB",
              slotKey: s.slot_key,
            });
          }
        }

        return {
          id: t.id,
          teamIndex: t.team_index,
          name: t.team_name || `Team ${t.team_index + 1}`,
          color: t.team_color || "#10b981",
          captainUserId: t.captain_user_id,
          players: Array.from(playerMap.values()),
        };
      });
    },
    enabled: open,
    staleTime: 30_000,
  });

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      {trigger && <DrawerTrigger asChild>{trigger}</DrawerTrigger>}
      <DrawerContent className="max-h-[85vh] bg-onyx text-pearl border-white/10">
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
            <div className="space-y-3 py-6 text-center text-sm text-mist">
              <p>Loading team sheets…</p>
            </div>
          ) : !teamsData || teamsData.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-xs text-mist">
              <Shield className="mx-auto mb-2 h-6 w-6 opacity-40 text-mist" />
              <p>No team rosters published for this session yet.</p>
            </div>
          ) : (
            <div className="space-y-6 overflow-y-auto max-h-[50vh] pr-1">
              {teamsData.map((team) => (
                <div
                  key={team.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 shadow-sm"
                  data-team-sheet={team.teamIndex}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-white/10">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: team.color }}
                        aria-hidden="true"
                      />
                      <h3 className="font-display text-sm font-bold text-pearl">
                        {team.name}
                      </h3>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist">
                      {team.players.length} {team.players.length === 1 ? "Player" : "Players"}
                    </span>
                  </div>

                  <ul className="mt-3 space-y-2">
                    {team.players.map((p) => (
                      <li
                        key={p.userId}
                        className="flex items-center justify-between py-1 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate font-semibold text-pearl">
                            {p.displayName}
                          </span>
                          {p.isCaptain && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em] text-gold"
                              title="Team Captain"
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
                        {p.username && (
                          <span className="text-[11px] text-mist truncate max-w-[30%]">
                            @{p.username}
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
                className="w-full rounded-2xl border border-white/10 bg-white/[0.04] py-3 text-xs font-bold uppercase tracking-[0.18em] text-mist transition hover:bg-white/[0.08] hover:text-pearl active:scale-[0.98]"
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
