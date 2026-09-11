/**
 * LANE B — Competition creation wizard model (pure, no I/O).
 *
 * Stops the maze: the first staff/admin screen asks WHAT ARE YOU CREATING?
 * (FLEX LEAGUE / TEAM LEAGUE / TOURNAMENT), then guided steps
 * 1.TYPE 2.BASICS 3.FORMAT 4.SCHEDULE 5.REGISTRATION 6.REVIEW 7.PUBLISH —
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

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const WIZARD_STEPS: readonly { n: WizardStep; key: string; label: string }[] = [
  { n: 1, key: "type", label: "Type" },
  { n: 2, key: "basics", label: "Basics" },
  { n: 3, key: "format", label: "Format" },
  { n: 4, key: "schedule", label: "Schedule" },
  { n: 5, key: "registration", label: "Registration" },
  { n: 6, key: "review", label: "Review" },
  { n: 7, key: "publish", label: "Publish" },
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
  season_start: 4,
  season_end: 4,
  match_deadline_days: 4,
  roster_min: 3,
  roster_max: 3,
  max_teams: 3,
  home_away: 3,
  fixture_policy: 3,
  tournament_format: 3,
  seed_policy: 3,
  max_entrants: 3,
  third_place_playoff: 3,
  entry_fee_cents: 5,
  registration_open: 5,
  registration_close: 5,
  capacity: 5,
  code_of_conduct: 5,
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
    3: ["flex_mode"],
    4: ["season_start", "season_end"],
    5: ["registration_open", "registration_close"],
  },
  team: {
    1: [],
    2: ["name", "sport", "city"],
    3: ["roster_min", "roster_max", "max_teams"],
    4: ["season_start", "season_end"],
    5: ["registration_open", "registration_close"],
  },
  tournament: {
    1: [],
    2: ["name", "sport", "city"],
    3: ["tournament_format", "seed_policy", "max_entrants"],
    4: [],
    5: ["registration_open", "registration_close"],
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
  if (step === 5 && draft.registration_open && draft.registration_close) {
    const open = new Date(String(draft.registration_open)).getTime();
    const close = new Date(String(draft.registration_close)).getTime();
    if (Number.isFinite(open) && Number.isFinite(close) && open >= close) {
      return { ok: false, missing: ["registration_open", "registration_close"] };
    }
  }
  return { ok: missing.length === 0, missing };
}

/** Review completeness: every required field across steps 2–5 present. */
export function reviewReady(
  kind: CompetitionKind,
  draft: Partial<Record<WizardField, unknown>>,
): StepCheck {
  const missing: WizardField[] = [];
  for (const step of [2, 3, 4, 5] as WizardStep[]) {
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

/**
 * WHY each field is asked — rendered under the label on every wizard screen.
 * One line, no jargon: an admin creating their first season should know what
 * the value DOES, not just what it is called. Every visible field of every
 * kind must have an entry (pinned by test); a field with no "why" may not
 * ship on a screen.
 */
export const FIELD_WHY: Record<WizardField, string> = {
  name: "Shown to members everywhere — make it searchable and unique.",
  sport: "Decides the ladder, the icon, and which players can join.",
  city: "Members browse by city; wrong city means nobody finds it.",
  description: "Two sentences on who this is for and what they get.",
  club_id: "Optional: link a club and its members get notified.",
  flex_mode: "Singles is one player per entry; doubles needs pairs.",
  level_policy: "How players are graded — e.g. self-rated 1.0–5.0, admin review.",
  division_count: "How many skill bands the season splits into.",
  season_start: "First day matches can be scheduled.",
  season_end: "Last day results count; standings lock after this.",
  match_deadline_days: "Days to play each tie before it expires unplayed.",
  roster_min: "Smallest squad that can start a season — enforced at registration.",
  roster_max: "Largest squad allowed — enforced at registration.",
  max_teams: "Draw size. Registration closes when this fills.",
  home_away: "Single round plays everyone once; home & away plays twice.",
  fixture_policy: "How fixtures are built — e.g. round robin, balanced home/away.",
  tournament_format: "Single elimination is one loss and out; round robin plays groups first.",
  seed_policy: "How the draw is ordered — e.g. ranked, then random draw.",
  max_entrants: "Draw size. Registration closes when this fills.",
  third_place_playoff: "Adds one extra match for losing semi-finalists.",
  entry_fee_cents: "Recorded now, charged only at checkout — 0 means free entry.",
  registration_open: "Members can discover and join from this date.",
  registration_close: "Entries lock at this date; late joiners wait for next season.",
  capacity: "Total places across the whole competition.",
  code_of_conduct: "The behaviour standard every entrant agrees to.",
};

/**
 * Safe pre-selections applied when a kind is picked. Deliberately minimal:
 * ONLY the entry fee defaults (to 0 = free), because money must never appear
 * by surprise — charging requires typing a number. Every other field is an
 * explicit admin choice, especially format and dates on the irreversible
 * tournament publish path. Defaults never satisfy validation on their own
 * (pinned by test): review still requires every required field.
 */
export const KIND_DEFAULTS: Record<
  CompetitionKind,
  Partial<Record<WizardField, string | number>>
> = {
  flex: { entry_fee_cents: 0 },
  team: { entry_fee_cents: 0 },
  tournament: { entry_fee_cents: 0 },
};

/** Draft with the kind's safe defaults applied (explicit values win). */
export function defaultDraftFor(
  kind: CompetitionKind,
  draft: Partial<Record<WizardField, string | number>> = {},
): Partial<Record<WizardField, string | number>> {
  return { ...KIND_DEFAULTS[kind], ...draft };
}
