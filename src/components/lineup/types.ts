/**
 * Local copy of the lineup data contract (spec 023 FR-008/FR-009/FR-016).
 *
 * Identical in shape to the types the server module exports. Components import
 * from here so they stay pure and never pull server code into the client bundle.
 */
import type { TickSymbol } from "@/lib/lineup/payment-tick";

export type LineupTick = { symbol: TickSymbol; label: string };

export type LineupSpot = {
  teamIndex: number;
  /** Formation slot key, for example "CB2", or "SUB" for the bench. */
  slot: string;
  userId: string;
  displayName: string;
  tick: LineupTick | null;
};

export type LineupTeam = { index: number; name: string; color: string };

export type LineupView = {
  sessionId: string;
  enabled: boolean;
  teamCount: number;
  /** Formation name, outfield players only, for example "4-3-3" or "1-2-1". */
  formation: string;
  teams: LineupTeam[];
  /** Map of slot key to cap. The bench cap is stored under "SUB". */
  positionLimits: Record<string, number>;
  spots: LineupSpot[];
  mySpot: { teamIndex: number; slot: string } | null;
  canEdit: boolean;
};

/** Brand tone for a team, mapped from the team colour string. */
export type TeamTone = "green" | "gold" | "white" | "graphite";

/**
 * Maps a stored team colour to a brand tone. Unknown colours fall back to green
 * so a team never renders without a colour.
 */
export function teamTone(color: string | null | undefined): TeamTone {
  const c = (color ?? "").toLowerCase();
  if (c.includes("gold") || c.includes("yellow")) return "gold";
  if (c.includes("white") || c.includes("pearl")) return "white";
  if (c.includes("graphite") || c.includes("grey") || c.includes("gray")) return "graphite";
  return "green";
}

export const TONE_CLASSES: Record<
  TeamTone,
  { ring: string; fill: string; text: string; dot: string }
> = {
  green: {
    ring: "border-emerald-core/70",
    fill: "bg-emerald-core/15",
    text: "text-emerald-glow",
    dot: "bg-emerald-glow",
  },
  gold: {
    ring: "border-gold/70",
    fill: "bg-gold/15",
    text: "text-gold",
    dot: "bg-gold",
  },
  white: {
    ring: "border-pearl/60",
    fill: "bg-pearl/10",
    text: "text-pearl",
    dot: "bg-pearl",
  },
  graphite: {
    ring: "border-mist/60",
    fill: "bg-mist/10",
    text: "text-mist",
    dot: "bg-mist",
  },
};
