import { z } from "zod";
import { PLAY_FORMATS_BY_SPORT } from "@/lib/play-format";
import {
  FEE_CHOICES,
  GENDER_CHOICES,
  HOST_PLAYS_CHOICES,
  lineupChoices,
  LINEUP_DEFAULT_TEAM_COUNT,
  LINEUP_SPORTS,
  SKILL_CHOICES,
  TEMPLATE_CHOICES,
  VENUE_TYPE_CHOICES,
  VISIBILITY_CHOICES,
} from "@/lib/session-create-guide";

// Operational read/options-document limits, not constraints on the sports table.
export const SESSION_OPTIONS_SPORT_LIMIT = 1000;
export const SESSION_OPTIONS_OUTPUT_BYTES = 262144;
export const sessionOptionsInputSchema = z
  .object({ sport: z.string().max(60).optional() })
  .strict();
export type SessionOptionsInput = z.infer<typeof sessionOptionsInputSchema>;

function readable(value: string): boolean {
  if (!value.trim()) return false;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return false;
  }
  try {
    encodeURIComponent(value);
    return true;
  } catch {
    return false;
  }
}
const name = z.string().min(1).max(200).refine(readable, "Unreadable option label");
const label = z.string().min(1).max(300).refine(readable, "Unreadable option label");
const format = z.string().min(1).max(32).refine(readable, "Unreadable format");
const id = z
  .string()
  .length(36)
  .uuid()
  .transform((value) => value.toLowerCase());
export const sessionOptionSportRowSchema = z.object({ id, name, slug: name }).strict();
export type SessionOptionSportRow = z.infer<typeof sessionOptionSportRowSchema>;

// A name not configured by the canonical helper, including inherited object
// keys such as constructor/toString, has no configured session format.
export function sessionFormatsForName(sportName: string): readonly string[] | null {
  return Object.hasOwn(PLAY_FORMATS_BY_SPORT, sportName) ? PLAY_FORMATS_BY_SPORT[sportName] : null;
}

const STEPS = [
  "1 Basics: title, sport, date/time, location",
  "2 Format: players, are you playing, free or paid",
  "3 Sport: format, match style",
  "4 Community: who can join, level, visibility",
  "5 Review & confirm",
] as const;
const RECURRENCE = [
  { value: null, label: "One-off (no repeat)" },
  { value: "FREQ=DAILY", label: "Daily" },
  { value: "FREQ=WEEKLY", label: "Weekly" },
  { value: "FREQ=WEEKLY;INTERVAL=2", label: "Every two weeks" },
  { value: "FREQ=MONTHLY", label: "Monthly" },
] as const;
const RECURRENCE_NOTE =
  "Repeating sessions are created as separate occurrences, subject to host-plan limits. A session is not recurring until series creation is confirmed.";
const booleanChoice = z.object({ value: z.boolean(), label }).strict();

export const sessionOptionsSchema = z
  .object({
    steps: z.array(label).length(5),
    sports: z
      .array(z.object({ name, formats: z.array(format).max(32).nullable() }).strict())
      .max(SESSION_OPTIONS_SPORT_LIMIT),
    price: z
      .array(z.object({ value: z.enum(["free", "fixed", "split"]), label }).strict())
      .length(3),
    host_plays: z.array(booleanChoice).length(2),
    who_can_join: z
      .array(z.object({ value: z.enum(["mixed", "men", "women"]), label }).strict())
      .length(3),
    level: z
      .array(
        z
          .object({ value: z.enum(["any", "beginner", "intermediate", "advanced", "pro"]), label })
          .strict(),
      )
      .length(5),
    venue_type: z
      .array(z.object({ value: z.enum(["indoor", "outdoor"]), label }).strict())
      .length(2),
    match_style: z
      .array(
        z
          .object({ value: z.enum(["casual", "king_stay", "league", "mini_playoff"]), label })
          .strict(),
      )
      .length(4),
    visibility: z
      .array(z.object({ value: z.enum(["public", "unlisted", "club", "private"]), label }).strict())
      .length(4),
    recurrence: z
      .array(
        z
          .object({
            value: z
              .enum(["FREQ=DAILY", "FREQ=WEEKLY", "FREQ=WEEKLY;INTERVAL=2", "FREQ=MONTHLY"])
              .nullable(),
            label,
          })
          .strict(),
      )
      .length(5),
    recurrence_note: z.literal(RECURRENCE_NOTE),
    lineup: z
      .object({
        applies_to: z.array(z.enum(LINEUP_SPORTS)).length(2),
        on_off: z.array(booleanChoice).length(2),
        team_counts: z
          .array(z.object({ value: z.number().int().min(2).max(4), label }).strict())
          .length(3),
        default_team_count: z.literal(LINEUP_DEFAULT_TEAM_COUNT),
        by_format: z
          .array(
            z
              .object({
                sport: z.enum(LINEUP_SPORTS),
                format,
                default_formation: format.nullable(),
                formations: z.array(format).max(32),
              })
              .strict(),
          )
          .max(32),
      })
      .strict(),
    evidence: z
      .object({
        scope: z.literal("caller_visible_sports"),
        complete: z.literal(true),
        sports_count: z.number().int().min(0).max(SESSION_OPTIONS_SPORT_LIMIT),
        returned_count: z.number().int().min(0).max(SESSION_OPTIONS_SPORT_LIMIT),
        sport_filter: z.string().min(1).max(60).nullable(),
      })
      .strict(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const issue = (field: string) =>
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: "Session options do not match verified canonical evidence",
      });
    const canonical = {
      steps: STEPS,
      price: FEE_CHOICES,
      host_plays: HOST_PLAYS_CHOICES,
      who_can_join: GENDER_CHOICES,
      level: SKILL_CHOICES,
      venue_type: VENUE_TYPE_CHOICES,
      match_style: TEMPLATE_CHOICES,
      visibility: VISIBILITY_CHOICES,
      recurrence: RECURRENCE,
      lineup: lineupChoices(),
    };
    for (const field of Object.keys(canonical) as Array<keyof typeof canonical>) {
      if (!same(value[field], canonical[field])) issue(field);
    }
    for (const sport of value.sports) {
      if (!same(sport.formats, sessionFormatsForName(sport.name))) issue("sports");
      if (
        value.evidence.sport_filter !== null &&
        sport.name.toLowerCase() !== value.evidence.sport_filter.toLowerCase()
      )
        issue("sports");
    }
    if (
      value.evidence.returned_count !== value.sports.length ||
      value.evidence.sports_count < value.sports.length ||
      (value.evidence.sport_filter === null && value.evidence.sports_count !== value.sports.length)
    )
      issue("evidence");
    if (new TextEncoder().encode(JSON.stringify(value)).byteLength > SESSION_OPTIONS_OUTPUT_BYTES)
      issue("evidence");
  });
export type SessionOptions = z.infer<typeof sessionOptionsSchema>;

/** Unverified projection only; the reader validates it before returning a
 * success. Caller-visible rows require a complete validated read receipt. */
export function projectSessionOptions(
  rows: readonly SessionOptionSportRow[],
  input: SessionOptionsInput,
) {
  const selected = input.sport
    ? rows.filter((row) => row.name.toLowerCase() === input.sport!.toLowerCase())
    : rows;
  return {
    steps: STEPS,
    sports: selected.map((row) => ({ name: row.name, formats: sessionFormatsForName(row.name) })),
    price: FEE_CHOICES,
    host_plays: HOST_PLAYS_CHOICES,
    who_can_join: GENDER_CHOICES,
    level: SKILL_CHOICES,
    venue_type: VENUE_TYPE_CHOICES,
    match_style: TEMPLATE_CHOICES,
    visibility: VISIBILITY_CHOICES,
    recurrence: RECURRENCE,
    recurrence_note: RECURRENCE_NOTE,
    lineup: lineupChoices(),
    evidence: {
      scope: "caller_visible_sports",
      complete: true,
      sports_count: rows.length,
      returned_count: selected.length,
      sport_filter: input.sport || null,
    },
  };
}

export const sessionOptionsErrorCodeSchema = z.enum([
  "unauthenticated",
  "invalid_input",
  "read_failed",
  "read_incomplete",
]);
export type SessionOptionsErrorCode = z.infer<typeof sessionOptionsErrorCodeSchema>;
export const sessionOptionsErrorSchema = z
  .object({
    code: sessionOptionsErrorCodeSchema,
    message: z.string().min(1).max(200),
    hint: z.string().min(1).max(250).optional(),
  })
  .strict();
const messages: Record<SessionOptionsErrorCode, string> = {
  unauthenticated: "Sign in to ILWIR first.",
  invalid_input: "Provide an optional sport name of at most 60 characters.",
  read_failed: "Could not read the available session options.",
  read_incomplete: "Complete session options could not be verified within the read bounds.",
};
export function sessionOptionsFailure(code: unknown) {
  const checked = sessionOptionsErrorCodeSchema.safeParse(code);
  const safeCode = checked.success ? checked.data : "read_failed";
  return {
    content: [{ type: "text" as const, text: `[${safeCode}] ${messages[safeCode]}` }],
    structuredContent: { error: { code: safeCode, message: messages[safeCode] } },
    isError: true as const,
  };
}
export function sessionOptionsResult(value: unknown, input: unknown) {
  const request = sessionOptionsInputSchema.safeParse(input);
  if (!request.success) return sessionOptionsFailure("invalid_input");
  const checked = sessionOptionsSchema.safeParse(value);
  if (!checked.success || checked.data.evidence.sport_filter !== (request.data.sport || null))
    return sessionOptionsFailure("read_incomplete");
  return {
    content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
    structuredContent: { session_options: checked.data },
  };
}
