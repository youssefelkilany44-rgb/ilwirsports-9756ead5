import { z } from "zod";

export const hostJoinLockInputSchema = z
  .object({
    session_id: z.string().uuid(),
    locked: z.boolean(),
    dry_run: z.boolean().default(false),
  })
  .strict();
export type HostJoinLockInput = z.infer<typeof hostJoinLockInputSchema>;

const sessionId = z.string().uuid();
export const hostJoinLockSchema = z.union([
  z
    .object({
      dry_run: z.literal(true),
      session_id: sessionId,
      would_set_locked: z.boolean(),
    })
    .strict(),
  z
    .object({
      session_id: sessionId,
      unchanged: z.literal(true),
      locked: z.boolean(),
    })
    .strict(),
  z
    .object({
      session_id: sessionId,
      locked: z.boolean(),
      receipt_basis: z.literal("affected_session_row"),
      side_effects: z.literal("not_verified"),
    })
    .strict(),
]);

const errorCode = z.enum([
  "unauthenticated",
  "forbidden",
  "role_check_failed",
  "invalid_input",
  "not_found",
  "read_failed",
  "conflict",
  "join_lock_unverified",
]);
const MESSAGES: Record<z.infer<typeof errorCode>, string> = {
  unauthenticated: "Sign in to manage this session.",
  forbidden: "Only the session host or an admin may change this setting.",
  role_check_failed: "Could not verify admin access. No join update was attempted.",
  invalid_input: "Supply a valid session and a boolean join setting.",
  not_found: "This session is no longer available. No join update was attempted.",
  read_failed: "Could not verify the current session. No join update was attempted.",
  conflict: "The session changed before this update. No join setting was changed by this request.",
  join_lock_unverified:
    "The join setting may have changed. Check the current session before repeating this action.",
};
export const hostJoinLockErrorSchema = z
  .object({
    code: errorCode,
    message: z.string().min(1).max(250),
    outcome: z.enum(["not_attempted", "not_applied", "unverified"]),
    trace_id: z.null(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const expected =
      value.code === "join_lock_unverified"
        ? "unverified"
        : value.code === "conflict"
          ? "not_applied"
          : "not_attempted";
    if (value.message !== MESSAGES[value.code] || value.outcome !== expected) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid public join-lock error" });
    }
  });

export function hostJoinLockFailure(code: unknown) {
  const parsed = errorCode.safeParse(code);
  // Unknown failures may follow a write; they must never invite a blind retry.
  const safeCode = parsed.success ? parsed.data : "join_lock_unverified";
  const error = hostJoinLockErrorSchema.parse({
    code: safeCode,
    message: MESSAGES[safeCode],
    outcome:
      safeCode === "join_lock_unverified"
        ? "unverified"
        : safeCode === "conflict"
          ? "not_applied"
          : "not_attempted",
    trace_id: null,
  });
  return {
    content: [{ type: "text" as const, text: `[${error.code}] ${error.message}` }],
    structuredContent: { error },
    isError: true as const,
  };
}

/** A successful result must bind the requested session, state and preview mode. */
export function hostJoinLockResult(payload: unknown, input: HostJoinLockInput) {
  const parsed = hostJoinLockSchema.safeParse(payload);
  if (!parsed.success) return hostJoinLockFailure("join_lock_unverified");
  const value = parsed.data;
  const preview = "dry_run" in value;
  const state = preview ? value.would_set_locked : value.locked;
  if (
    value.session_id.toLowerCase() !== input.session_id.toLowerCase() ||
    state !== input.locked ||
    (preview && !input.dry_run) ||
    (input.dry_run && !preview && !("unchanged" in value))
  ) {
    return hostJoinLockFailure("join_lock_unverified");
  }
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: { join_lock: value },
  };
}
