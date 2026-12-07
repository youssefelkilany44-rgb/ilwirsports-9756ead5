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
  /** Public profile photo. Absent when the player has none. */
  avatarUrl?: string | null;
  /** Membership tier key for the avatar ring ("free" | "plus" | "pro" | "elite"). Absent when unknown. */
  tier?: string | null;
};

/** A joined player who holds no spot yet. Host/admin viewers only: never sent to other viewers. */
export type LineupUnplacedPlayer = {
  userId: string;
  displayName: string;
  tick: LineupTick | null;
  /** Public profile photo. Absent when the player has none. */
  avatarUrl?: string | null;
  /** Membership tier key for the avatar ring. Absent when unknown. */
  tier?: string | null;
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
  /** The session's join capacity, the input to the default bench size. Null when it cannot be read. */
  capacity: number | null;
  teams: LineupTeam[];
  positionLimits: Record<string, number>;
  spots: LineupSpot[];
  mySpot: { teamIndex: number; slot: string; userId?: string } | null;
  canEdit: boolean;
  /**
   * Host/admin only: active players (joined or attended, no rejected payment) who hold no spot,
   * so the host can place them. Absent for every other viewer, empty when everyone is placed.
   */
  unplacedPlayers?: LineupUnplacedPlayer[];
};

export type PublicLineupSpot = {
  teamIndex: number;
  slot: string;
  displayName: string;
  /** Public profile photo, public sessions only. Absent when the player has none. */
  avatarUrl?: string | null;
  /** Membership tier key, public sessions only. Absent when unknown. */
  tier?: string | null;
  /** Sanitized public commitment state: never includes payment, receipt or payer records. */
  tick: LineupTick | null;
};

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

export type ServerTeamSheetPlayer = {
  userId: string;
  displayName: string;
  avatarUrl?: string | null;
  tier?: string | null;
  isCaptain: boolean;
  isBench: boolean;
  slotKey?: string | null;
};

export type ServerTeamSheetTeam = {
  id: string;
  teamIndex: number;
  name: string;
  color: string;
  captainUserId: string | null;
  players: ServerTeamSheetPlayer[];
};
