import { z } from "zod";
import { shareUrl } from "@/lib/routes";
import { SESSION_SLUG_REGEX } from "@/lib/slug";
import { MAX_SESSION_CAPACITY } from "@/lib/lineup/capacity";
import { formationFor, SLOT_KEY_PATTERN } from "@/lib/mcp/session-lineup-mcp";

const sessionId = z.string().uuid();
const count = z.number().int().nonnegative().safe();
const slotKey = z.string().regex(SLOT_KEY_PATTERN);

const NO_SLUG_NOTE = "This session has no public slug yet, so only the id-based link is available.";
const PRIVATE_SHARE_NOTE =
  "Private, club and unlisted sessions are shared with an invite code from the app, not a /join link.";

/** Preserve the service's two branches: the id fallback has no visibility key. */
export const hostShareLinksSchema = z
  .union([
    z
      .object({
        session_id: sessionId,
        slug: z.null(),
        session_url: z.string().url(),
        join_url: z.null(),
        note: z.literal(NO_SLUG_NOTE),
      })
      .strict(),
    z
      .object({
        session_id: sessionId,
        slug: z.string().regex(SESSION_SLUG_REGEX),
        // Mirrors public.session_visibility; the service treats null as public.
        visibility: z.enum(["public", "private", "club", "unlisted"]).nullable(),
        session_url: z.string().url(),
        join_url: z.string().url().nullable(),
        note: z.literal(PRIVATE_SHARE_NOTE).nullable(),
      })
      .strict(),
  ])
  .superRefine((value, ctx) => {
    const expectedSession =
      value.slug === null ? shareUrl.sessionById(value.session_id) : shareUrl.session(value.slug);
    if (value.session_url !== expectedSession) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["session_url"],
        message: "Invalid canonical session link",
      });
    }
    if (value.slug !== null) {
      const publicSession = value.visibility === null || value.visibility === "public";
      if (value.join_url !== (publicSession ? shareUrl.join(value.slug) : null)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["join_url"],
          message: "Invalid join link for visibility",
        });
      }
      if (value.note !== (publicSession ? null : PRIVATE_SHARE_NOTE)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["note"],
          message: "Invalid sharing guidance",
        });
      }
    }
  });

const lineupSpotSchema = z
  .object({
    user_id: z.string().uuid(),
    team_index: z.number().int().min(0).max(3),
    slot: slotKey,
    player: z.string().min(1),
    // These are labels from the real tickFor service, not payment proof.
    tick: z
      .enum([
        "Host",
        "Confirmed",
        "Paid",
        "Awaiting payment",
        "Pending host approval",
        "Payment check needed",
      ])
      .nullable(),
  })
  .strict();

export const hostLineupSchema = z
  .object({
    session_id: sessionId,
    enabled: z.boolean(),
    sport: z.string().nullable(),
    format: z.string().nullable(),
    formation: z.string().min(1).nullable(),
    team_count: z.number().int().min(2).max(4),
    teams: z
      .array(
        z
          .object({
            index: z.number().int().min(0).max(3),
            name: z.string().min(1).max(24),
            filled: count,
            open_slots: z.array(slotKey).max(MAX_SESSION_CAPACITY),
            spots: z.array(lineupSpotSchema).max(MAX_SESSION_CAPACITY),
          })
          .strict(),
      )
      .min(2)
      .max(4),
    bench: count,
    counts: z
      .object({
        starters_needed: count,
        filled: count,
        open_starting_spots: count,
      })
      .strict(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const invalid = (path: Array<string | number>, message: string) => {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    };
    const formation = formationFor(value, value.formation ?? "");
    const startingSlots = formation?.slots.map((slot) => slot.key) ?? [];
    const users = new Set<string>();
    let filled = 0;
    let bench = 0;
    if (value.teams.length !== value.team_count) invalid(["teams"], "Team count mismatch");
    value.teams.forEach((team, index) => {
      if (team.index !== index) invalid(["teams", index, "index"], "Invalid team sequence");
      if (team.filled !== team.spots.length)
        invalid(["teams", index, "filled"], "Filled count mismatch");
      const taken = new Set<string>();
      team.spots.forEach((spot, spotIndex) => {
        const path = ["teams", index, "spots", spotIndex];
        if (spot.team_index !== team.index)
          invalid([...path, "team_index"], "Spot belongs to another team");
        const user = spot.user_id.toLowerCase();
        if (users.has(user)) invalid([...path, "user_id"], "Duplicate player");
        users.add(user);
        if (spot.slot === "SUB") {
          // Several different players may share the bench slot on one team.
          bench += 1;
        } else {
          if (!startingSlots.includes(spot.slot))
            invalid([...path, "slot"], "Slot is not in the formation");
          if (taken.has(spot.slot)) invalid([...path, "slot"], "Duplicate starting slot");
          taken.add(spot.slot);
        }
      });
      const open = startingSlots.filter((slot) => !taken.has(slot));
      if (
        open.length !== team.open_slots.length ||
        open.some((slot, at) => team.open_slots[at] !== slot)
      ) {
        invalid(
          ["teams", index, "open_slots"],
          "Open slots do not match the formation and occupied spots",
        );
      }
      filled += team.spots.length;
    });
    const startersNeeded = value.team_count * startingSlots.length;
    if (filled > MAX_SESSION_CAPACITY)
      invalid(["counts", "filled"], "Lineup exceeds the session limit");
    if (!value.enabled && filled !== 0) invalid(["enabled"], "A disabled lineup has no spots");
    if (value.bench !== bench) invalid(["bench"], "Bench count mismatch");
    if (value.counts.filled !== filled) invalid(["counts", "filled"], "Filled count mismatch");
    if (value.counts.starters_needed !== startersNeeded)
      invalid(["counts", "starters_needed"], "Starting capacity mismatch");
    if (value.counts.open_starting_spots !== Math.max(0, startersNeeded - (filled - bench))) {
      invalid(["counts", "open_starting_spots"], "Open starting count mismatch");
    }
  });

const hostReadErrorCodeSchema = z.enum([
  "unauthenticated",
  "invalid_input",
  "not_found",
  "forbidden",
  "role_check_failed",
  "session_not_found",
  "read_failed",
  "read_incomplete",
]);
const ERROR_MESSAGES: Record<z.infer<typeof hostReadErrorCodeSchema>, string> = {
  unauthenticated: "Sign in to ILWIR to manage your sessions.",
  invalid_input: "A valid session identity is required.",
  not_found: "This session is no longer available.",
  forbidden: "Only the session host (or an ILWIR admin) can do that.",
  role_check_failed: "Could not verify admin role.",
  session_not_found: "Session not found.",
  read_failed: "Could not read the session.",
  read_incomplete: "Session details could not be validated. Refresh and retry.",
};

export const hostReadErrorSchema = z
  .object({
    code: hostReadErrorCodeSchema,
    message: z.string().min(1).max(200),
  })
  .strict()
  .refine((value) => value.message === ERROR_MESSAGES[value.code], "Invalid public error message");

/** Never relay a dependency's raw message, even for an otherwise known code. */
export function hostReadFailure(code: unknown) {
  const checked = hostReadErrorCodeSchema.safeParse(code);
  const safeCode = checked.success ? checked.data : "read_failed";
  const error = hostReadErrorSchema.parse({ code: safeCode, message: ERROR_MESSAGES[safeCode] });
  return {
    content: [{ type: "text" as const, text: `[${error.code}] ${error.message}` }],
    structuredContent: { error },
    isError: true as const,
  };
}

export function hostShareLinksResult(payload: unknown, requestedSessionId: string) {
  const checked = hostShareLinksSchema.safeParse(payload);
  if (
    !checked.success ||
    checked.data.session_id.toLowerCase() !== requestedSessionId.toLowerCase()
  ) {
    return hostReadFailure("read_incomplete");
  }
  return {
    content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
    structuredContent: { share_links: checked.data },
  };
}

export function hostLineupResult(payload: unknown, requestedSessionId: string) {
  const checked = hostLineupSchema.safeParse(payload);
  if (
    !checked.success ||
    checked.data.session_id.toLowerCase() !== requestedSessionId.toLowerCase()
  ) {
    return hostReadFailure("read_incomplete");
  }
  return {
    content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
    structuredContent: { session_lineup: checked.data },
  };
}
