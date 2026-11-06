/**
 * FR-010 formations: the one source of truth for lineup shapes.
 *
 * Naming rule (owner, 2026-10-26): a formation name counts OUTFIELD players only.
 * The goalkeeper is always added on top, so `sum(digits of name) + 1 === starters`
 * for every formation. Futsal "1-2-1" is 4 outfield + GK = 5 players.
 *
 * Slot geometry: x and y are percentages of the pitch drawing. x runs 0 (left) to
 * 100 (right). y runs 0 (attacking end, top) to 100 (own goal, bottom), so the
 * goalkeeper sits near y 92.
 *
 * Slot labels are English here. The seven-locale copy is T20 and is not built in
 * this file.
 */
import { playFormatSpec } from "@/lib/play-format";

export type LineupSport = "Football" | "Futsal";

export type SlotRole = "GK" | "DEF" | "MID" | "FWD";

export type FormationSlot = {
  /** Stable key stored on a lineup row, for example "CB2". */
  key: string;
  /** English label shown under the slot. */
  label: string;
  role: SlotRole;
  /** Pitch position, 0-100 across. */
  x: number;
  /** Pitch position, 0-100 from the attacking end. */
  y: number;
};

export type Formation = {
  sport: LineupSport;
  /** Play format label, for example "11v11" or "5v5". */
  format: string;
  /** Formation name, outfield players only, for example "4-3-3". */
  name: string;
  slots: readonly FormationSlot[];
};

export type FormationLimits = {
  teamCount: number;
  /** Starters per team, goalkeeper included. */
  startersPerTeam: number;
  /** teamCount x startersPerTeam. */
  startersNeeded: number;
  /** Default SUB cap: max(0, floor(capacity / teamCount) - startersPerTeam). */
  subCap: number;
  /** Starting spots left empty when capacity is below startersNeeded. Advisory only. */
  emptyStartingSpots: number;
};

const GK: FormationSlot = { key: "GK", label: "GK", role: "GK", x: 50, y: 92 };

function slot(key: string, label: string, role: SlotRole, x: number, y: number): FormationSlot {
  return { key, label, role, x, y };
}

/**
 * Formations per sport and format. The first entry of each list is the default.
 * Slot lists for the non-default shapes (4-4-2, 3-5-2) are layouts chosen here;
 * the spec fixes only their names and counts.
 */
export const FORMATIONS: Record<string, Record<string, readonly Formation[]>> = {
  Football: {
    "11v11": [
      {
        sport: "Football",
        format: "11v11",
        name: "4-3-3",
        slots: [
          GK,
          slot("LB", "LB", "DEF", 14, 74),
          slot("CB", "CB", "DEF", 38, 76),
          slot("CB2", "CB", "DEF", 62, 76),
          slot("RB", "RB", "DEF", 86, 74),
          slot("CM", "CM", "MID", 28, 52),
          slot("CM2", "CM", "MID", 50, 56),
          slot("CM3", "CM", "MID", 72, 52),
          slot("LW", "LW", "FWD", 18, 22),
          slot("ST", "ST", "FWD", 50, 16),
          slot("RW", "RW", "FWD", 82, 22),
        ],
      },
      {
        sport: "Football",
        format: "11v11",
        name: "4-4-2",
        slots: [
          GK,
          slot("LB", "LB", "DEF", 14, 74),
          slot("CB", "CB", "DEF", 38, 76),
          slot("CB2", "CB", "DEF", 62, 76),
          slot("RB", "RB", "DEF", 86, 74),
          slot("LM", "LM", "MID", 14, 50),
          slot("CM", "CM", "MID", 38, 54),
          slot("CM2", "CM", "MID", 62, 54),
          slot("RM", "RM", "MID", 86, 50),
          slot("ST", "ST", "FWD", 38, 20),
          slot("ST2", "ST", "FWD", 62, 20),
        ],
      },
      {
        sport: "Football",
        format: "11v11",
        name: "3-5-2",
        slots: [
          GK,
          slot("CB", "CB", "DEF", 30, 76),
          slot("CB2", "CB", "DEF", 50, 78),
          slot("CB3", "CB", "DEF", 70, 76),
          slot("LWB", "LWB", "MID", 10, 52),
          slot("CM", "CM", "MID", 30, 54),
          slot("CM2", "CM", "MID", 50, 56),
          slot("CM3", "CM", "MID", 70, 54),
          slot("RWB", "RWB", "MID", 90, 52),
          slot("ST", "ST", "FWD", 40, 20),
          slot("ST2", "ST", "FWD", 60, 20),
        ],
      },
    ],
    "9v9": [
      {
        sport: "Football",
        format: "9v9",
        name: "3-3-2",
        slots: [
          GK,
          slot("LB", "LB", "DEF", 18, 74),
          slot("CB", "CB", "DEF", 50, 76),
          slot("RB", "RB", "DEF", 82, 74),
          slot("LM", "LM", "MID", 18, 50),
          slot("CM", "CM", "MID", 50, 54),
          slot("RM", "RM", "MID", 82, 50),
          slot("ST", "ST", "FWD", 40, 20),
          slot("ST2", "ST", "FWD", 60, 20),
        ],
      },
    ],
    "7v7": [
      {
        sport: "Football",
        format: "7v7",
        name: "2-3-1",
        slots: [
          GK,
          slot("LB", "LB", "DEF", 26, 72),
          slot("RB", "RB", "DEF", 74, 72),
          slot("LM", "LM", "MID", 18, 50),
          slot("CM", "CM", "MID", 50, 54),
          slot("RM", "RM", "MID", 82, 50),
          slot("ST", "ST", "FWD", 50, 20),
        ],
      },
    ],
    "5v5": [
      {
        sport: "Football",
        format: "5v5",
        name: "1-2-1",
        slots: [
          GK,
          slot("CB", "CB", "DEF", 50, 70),
          slot("LW", "LW", "MID", 26, 46),
          slot("RW", "RW", "MID", 74, 46),
          slot("ST", "ST", "FWD", 50, 20),
        ],
      },
    ],
  },
  Futsal: {
    "4v4": [
      {
        sport: "Futsal",
        format: "4v4",
        name: "2-1",
        slots: [
          slot("GK", "Goalkeeper", "GK", 50, 92),
          slot("ALA", "Left Wing", "DEF", 28, 58),
          slot("ALA2", "Right Wing", "DEF", 72, 58),
          slot("PIVO", "Striker", "FWD", 50, 24),
        ],
      },
    ],
    "5v5": [
      {
        sport: "Futsal",
        format: "5v5",
        name: "1-2-1",
        slots: [
          slot("GK", "Goalkeeper", "GK", 50, 92),
          slot("FIXO", "Defender", "DEF", 50, 70),
          slot("ALA", "Left Wing", "MID", 26, 48),
          slot("ALA2", "Right Wing", "MID", 74, 48),
          slot("PIVO", "Striker", "FWD", 50, 22),
        ],
      },
    ],
    "6v6": [
      {
        sport: "Futsal",
        format: "6v6",
        name: "2-2-1",
        slots: [
          slot("GK", "Goalkeeper", "GK", 50, 92),
          slot("FIXO", "Defender", "DEF", 34, 72),
          slot("FIXO2", "Defender 2", "DEF", 66, 72),
          slot("ALA", "Left Wing", "MID", 26, 48),
          slot("ALA2", "Right Wing", "MID", 74, 48),
          slot("PIVO", "Striker", "FWD", 50, 22),
        ],
      },
    ],
  },
};

/** Every formation for a sport and format, default first. Empty when none is defined. */
export function formationsFor(
  sport: string | null | undefined,
  format: string | null | undefined,
): readonly Formation[] {
  if (!sport || !format) return [];
  const spec = playFormatSpec(sport, format);
  if (!spec) return [];
  const list = FORMATIONS[sport]?.[format];
  return list ?? [];
}

/** The default formation for a sport and format, or null for an unknown combination. */
export function defaultFormation(
  sport: string | null | undefined,
  format: string | null | undefined,
): Formation | null {
  return formationsFor(sport, format)[0] ?? null;
}

/** Friendly formation label for a stable slot key; unknown keys stay recognizable. */
export function lineupSlotLabel(
  sport: string | null | undefined,
  format: string | null | undefined,
  formationName: string | null | undefined,
  slotKey: string,
): string {
  const formation = formationsFor(sport, format).find((item) => item.name === formationName);
  return formation?.slots.find((item) => item.key === slotKey)?.label ?? slotKey;
}

/**
 * Default limits for a team count and capacity. Returns null for a team count
 * outside 2-4, a non-integer team count, or a missing formation. Never blocks a
 * lineup: a short capacity only reports empty starting spots.
 */
export function defaultLimits(
  formation: Formation | null | undefined,
  capacity: number,
  teamCount: number,
): FormationLimits | null {
  if (!formation) return null;
  if (!Number.isInteger(teamCount) || teamCount < 2 || teamCount > 4) return null;
  if (!Number.isFinite(capacity) || capacity < 0) return null;
  const startersPerTeam = formation.slots.length;
  const startersNeeded = teamCount * startersPerTeam;
  return {
    teamCount,
    startersPerTeam,
    startersNeeded,
    subCap: Math.max(0, Math.floor(capacity / teamCount) - startersPerTeam),
    emptyStartingSpots: Math.max(0, startersNeeded - capacity),
  };
}
