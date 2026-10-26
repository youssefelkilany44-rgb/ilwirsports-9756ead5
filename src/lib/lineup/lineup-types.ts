/**
 * Lineup data shapes shared by the server path (lineup.server.ts) and the UI.
 * Kept free of server imports so client components can import it safely.
 */

export type LineupTick = { symbol: "✅" | "⏳"; label: string };

export type LineupTeam = { index: number; name: string; color: string };

export type LineupSpot = {
  teamIndex: number;
  slot: string;
  userId: string;
  displayName: string;
  tick: LineupTick | null;
};

export type LineupView = {
  sessionId: string;
  enabled: boolean;
  /** The session's sport name, for example "Futsal". Null when the session has no sport. */
  sport: string | null;
  /** The session's play format, for example "5v5". Null when not set. */
  format: string | null;
  teamCount: number;
  formation: string;
  teams: LineupTeam[];
  positionLimits: Record<string, number>;
  spots: LineupSpot[];
  mySpot: { teamIndex: number; slot: string } | null;
  canEdit: boolean;
};

export type PublicLineupSpot = { teamIndex: number; slot: string; displayName: string };

/** Anonymous view. `spots` is null for a private session: only the per-team counts are shown. */
export type PublicLineupView = {
  sessionId: string;
  enabled: boolean;
  teamCount: number;
  formation: string;
  teams: LineupTeam[];
  positionLimits: Record<string, number>;
  isPublic: boolean;
  filledByTeam: number[];
  spots: PublicLineupSpot[] | null;
};

export type LineupFailure = { ok: false; code: string; message: string };
export type LineupOutcome<T extends object = object> = ({ ok: true } & T) | LineupFailure;
