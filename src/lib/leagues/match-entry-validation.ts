/**
 * What a captain may type into one match event (024 / US2 / T021).
 *
 * Pure on purpose: the server guard, the captain panel and the tests all read
 * the same sentences, so a refusal means the same thing on every surface.
 */

export const CAPTAIN_ENTRY_KINDS = ["goal", "own_goal", "assist", "yellow", "red"] as const;
export type CaptainEntryKind = (typeof CAPTAIN_ENTRY_KINDS)[number];

export const MATCH_ENTRY_MINUTE_MIN = 0;
export const MATCH_ENTRY_MINUTE_MAX = 200;
export const MATCH_ENTRY_NOTE_MAX = 200;

export const NOT_IN_SQUAD_MESSAGE = "Player is not in this match squad";
export const KIND_MESSAGE = "Choose goal, own goal, assist, yellow or red.";
export const MINUTE_MESSAGE = `Minute must be a whole number from ${MATCH_ENTRY_MINUTE_MIN} to ${MATCH_ENTRY_MINUTE_MAX}.`;
export const NOTE_MESSAGE = `Note must be ${MATCH_ENTRY_NOTE_MAX} characters or fewer.`;

export type MatchEntryInput = {
  kind: string;
  userId: string;
  /** A number from the server, or the raw text of the minute field. */
  minute?: number | string | null;
  note?: string | null;
  /** user_ids named in THIS fixture's squad for the captain's own team. */
  squadUserIds: readonly string[];
};

export type MatchEntryValue = {
  kind: CaptainEntryKind;
  userId: string;
  minute: number | null;
  note: string | null;
};

export type MatchEntryResult = { ok: true; value: MatchEntryValue } | { ok: false; error: string };

function parseMinute(raw: number | string | null | undefined): number | null | "invalid" {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (text === "") return null;
    if (!/^\d+$/.test(text)) return "invalid";
    raw = Number(text);
  }
  if (typeof raw !== "number" || !Number.isInteger(raw)) return "invalid";
  if (raw < MATCH_ENTRY_MINUTE_MIN || raw > MATCH_ENTRY_MINUTE_MAX) return "invalid";
  return raw;
}

export function validateMatchEntry(input: MatchEntryInput): MatchEntryResult {
  if (!(CAPTAIN_ENTRY_KINDS as readonly string[]).includes(input.kind)) {
    return { ok: false, error: KIND_MESSAGE };
  }

  const minute = parseMinute(input.minute);
  if (minute === "invalid") return { ok: false, error: MINUTE_MESSAGE };

  const note = input.note == null ? "" : input.note.trim();
  if (note.length > MATCH_ENTRY_NOTE_MAX) return { ok: false, error: NOTE_MESSAGE };

  if (!input.squadUserIds.includes(input.userId)) {
    return { ok: false, error: NOT_IN_SQUAD_MESSAGE };
  }

  return {
    ok: true,
    value: {
      kind: input.kind as CaptainEntryKind,
      userId: input.userId,
      minute,
      note: note === "" ? null : note,
    },
  };
}
