/**
 * Lineup data contract for client components (spec 023 T14: unified).
 *
 * The server module is the single source of the shapes. These are type-only re-exports, so
 * no server code reaches the client bundle. LineupView there also carries sport and format,
 * which the pitch uses to pick the formation geometry.
 */
export type {
  LineupSpot,
  LineupTeam,
  LineupTick,
  LineupView,
} from "@/lib/lineup/lineup.server";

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
