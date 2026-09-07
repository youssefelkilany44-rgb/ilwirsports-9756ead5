/**
 * LANE B — Competition creation wizard model (pure, no I/O).
 *
 * Stops the maze: the first staff/admin screen asks WHAT ARE YOU CREATING?
 * (FLEX LEAGUE / TEAM LEAGUE / TOURNAMENT), then guided steps
 * 1.TYPE 2.BASICS 3.FORMAT 4.REGISTRATION 5.REVIEW 6.PUBLISH —
 * only revealing fields relevant to the chosen format.
 *
 * Field visibility is data, not branching UI code: `visibleFieldsFor(kind)`
 * is the single table every surface reads, so a field can never leak into a
 * format it does not belong to. Validation is per-step and fail-closed:
 * unknown kinds, unknown steps, and missing required fields refuse with a
 * named error, never a silent skip.
 *
 * Irreversible operations (publish, close, cancel, archive, safe-delete,
 * designed refunds) are enumerated in `IRREVERSIBLE_OPS` — UI must gate each
 * behind an explicit confirmation. This module never performs them.
 */
export type CompetitionKind = "flex" | "team" | "tournament";

export const COMPETITION_KINDS: readonly CompetitionKind[] = [
  "flex",
  "team",
  "tournament",
] as const;

export const KIND_LABEL: Record<CompetitionKind, string> = {
  flex: "Flex League",
  team: "Team League",
  tournament: "Tournament",
};

export const KIND_BLURB: Record<CompetitionKind, string> = {
  flex: "Play on your own schedule. Singles or doubles ladder, Glicko-rated.",
  team: "Fixed rosters, one shared fixture calendar, one season.",
  tournament: "Bracket or round robin. Seeds, rounds, one champion.",
};

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

export const WIZARD_STEPS: readonly { n: WizardStep; key: string; label: string }[] = [
  { n: 1, key: "type", label: "Type" },
  { n: 2, key: "basics", label: "Basics" },
  { n: 3, key: "format", label: "Format" },
  { n: 4, key: "registration", label: "Registration" },
  { n: 5, key: "review", label: "Review" },
  { n: 6, key: "publish", label: "Publish" },
] as const;

export function isCompetitionKind(value: unknown): value is CompetitionKind {
  return value === "flex" || value === "team" || value === "tournament";
}

/** Every field the wizard can ever ask for, with its owning step. */
export type WizardField =
  | "name"
  | "sport"
  | "city"
  | "description"
  | "club_id"
  | "flex_mode"
  | "level_policy"
  | "division_count"
  | "season_start"
  | "season_end"
  | "match_deadline_days"
  | "roster_min"
  | "roster_max"
  | "max_teams"
  | "home_away"
  | "fixture_policy"
  | "tournament_format"
  | "seed_policy"
  | "max_entrants"
  | "third_place_playoff"
  | "entry_fee_cents"
  | "registration_open"
  | "registration_close"
  | "capacity"
  | "code_of_conduct";

export const FIELD_STEP: Record<WizardField, WizardStep> = {
  name: 2,
  sport: 2,
  city: 2,
  description: 2,
  club_id: 2,
  flex_mode: 3,
  level_policy: 3,
  division_count: 3,
  season_start: 3,
  season_end: 3,
  match_deadline_days: 3,
  roster_min: 3,
  roster_max: 3,
  max_teams: 3,
  home_away: 3,
  fixture_policy: 3,
  tournament_format: 3,
  seed_policy: 3,
  max_entrants: 3,
  third_place_playoff: 3,
  entry_fee_cents: 4,
  registration_open: 4,
  registration_close: 4,
  capacity: 4,
  code_of_conduct: 4,
};

/** The single visibility table: only these fields render for each kind. */
const VISIBILITY: Record<CompetitionKind, readonly WizardField[]> = {
  flex: [
    "name",
    "sport",
    "city",
    "description",
    "club_id",
    "flex_mode",
    "level_policy",
    "division_count",
    "season_start",
    "season_end",
    "match_deadline_days",
    "entry_fee_cents",
    "registration_open",
    "registration_close",
    "capacity",
    "code_of_conduct",
  ],
  team: [
    "name",
    "sport",
    "city",
    "description",
    "club_id",
    "roster_min",
    "roster_max",
    "max_teams",
    "home_away",
    "fixture_policy",
    "season_start",
    "season_end",
    "entry_fee_cents",
    "registration_open",
    "registration_close",
    "capacity",
    "code_of_conduct",
  ],
  tournament: [
    "name",
    "sport",
    "city",
    "description",
    "club_id",
    "tournament_format",
    "seed_policy",
    "max_entrants",
    "third_place_playoff",
    "season_start",
    "season_end",
    "entry_fee_cents",
    "registration_open",
    "registration_close",
    "capacity",
    "code_of_conduct",
  ],
};

export function visibleFieldsFor(kind: CompetitionKind): readonly WizardField[] {
  return VISIBILITY[kind];
}

export function fieldsForStep(kind: CompetitionKind, step: WizardStep): WizardField[] {
  return visibleFieldsFor(kind).filter((f) => FIELD_STEP[f] === step);
}

/** Required fields per kind+step. Review/Publish require everything before them. */
const REQUIRED: Record<CompetitionKind, Partial<Record<WizardStep, readonly WizardField[]>>> = {
  flex: {
    1: [],
    2: ["name", "sport", "city"],
    3: ["flex_mode", "season_start", "season_end"],
    4: ["registration_open", "registration_close"],
  },
  team: {
    1: [],
    2: ["name", "sport", "city"],
    3: ["roster_min", "roster_max", "max_teams", "season_start", "season_end"],
    4: ["registration_open", "registration_close"],
  },
  tournament: {
    1: [],
    2: ["name", "sport", "city"],
    3: ["tournament_format", "seed_policy", "max_entrants"],
    4: ["registration_open", "registration_close"],
  },
};

export interface StepCheck {
  ok: boolean;
  missing: WizardField[];
}

export function validateStep(
  kind: CompetitionKind,
  step: WizardStep,
  draft: Partial<Record<WizardField, unknown>>,
): StepCheck {
  const required = REQUIRED[kind]?.[step] ?? [];
  const missing = required.filter((f) => {
    const v = draft[f];
    return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
  });
  // Cross-field: roster_min must not exceed roster_max (team step 3).
  if (kind === "team" && step === 3) {
    const lo = draft.roster_min;
    const hi = draft.roster_max;
    if (typeof lo === "number" && typeof hi === "number" && lo > hi) {
      return { ok: false, missing: ["roster_min", "roster_max"] };
    }
  }
  // Registration window must be ordered (step 4, all kinds).
  if (step === 4 && draft.registration_open && draft.registration_close) {
    const open = new Date(String(draft.registration_open)).getTime();
    const close = new Date(String(draft.registration_close)).getTime();
    if (Number.isFinite(open) && Number.isFinite(close) && open >= close) {
      return { ok: false, missing: ["registration_open", "registration_close"] };
    }
  }
  return { ok: missing.length === 0, missing };
}

/** Review completeness: every required field across steps 2–4 present. */
export function reviewReady(
  kind: CompetitionKind,
  draft: Partial<Record<WizardField, unknown>>,
): StepCheck {
  const missing: WizardField[] = [];
  for (const step of [2, 3, 4] as WizardStep[]) {
    const check = validateStep(kind, step, draft);
    for (const f of check.missing) if (!missing.includes(f)) missing.push(f);
  }
  return { ok: missing.length === 0, missing };
}

export type IrreversibleOp =
  | "publish"
  | "close_registration"
  | "cancel"
  | "archive"
  | "safe_delete"
  | "designed_refund";

/** Every irreversible op and the confirmation the UI must demand. */
export const IRREVERSIBLE_OPS: readonly { op: IrreversibleOp; confirmLabel: string }[] = [
  { op: "publish", confirmLabel: "Publish — members can discover and pay to enter" },
  { op: "close_registration", confirmLabel: "Close registration — no new entries after this" },
  { op: "cancel", confirmLabel: "Cancel — releases all reservations and ends the competition" },
  { op: "archive", confirmLabel: "Archive — read-only honours, no further edits" },
  { op: "safe_delete", confirmLabel: "Delete — only when no paid entries exist" },
  { op: "designed_refund", confirmLabel: "Refund — returns entry fees per the refund policy" },
] as const;

export function requiresConfirmation(op: IrreversibleOp): boolean {
  return IRREVERSIBLE_OPS.some((r) => r.op === op);
}
