import { z } from "zod";

export const backgroundJobsInput = z
  .object({
    family: z.literal("paid_delivery").default("paid_delivery"),
    limit: z.number().int().min(1).max(100).default(25),
    before: z.string().min(12).max(256).optional(),
  })
  .strict();
export type BackgroundJobsInput = z.infer<typeof backgroundJobsInput>;

const timestamp = z
  .string()
  .datetime({ offset: true })
  .refine(
    (value) =>
      Number(value.slice(0, 4)) > 0 && !/\.\d{7}/.test(value) && Number.isFinite(Date.parse(value)),
    "Invalid database timestamp",
  );
export const paidDeliveryState = z.enum(["queued", "sending", "accepted", "suppressed", "failed"]);
export const paidDeliveryJobRow = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(["merchant_email", "buyer_receipt"]),
    status: paidDeliveryState,
    attempts: z.number().int().nonnegative(),
    created_at: timestamp,
    next_attempt_at: timestamp,
    lease_until: timestamp.nullable(),
    last_error: z.string().nullable(),
  })
  .strict();
type PaidDeliveryJobRow = z.infer<typeof paidDeliveryJobRow>;

export const backgroundJob = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(["merchant_email", "buyer_receipt"]),
    recorded_status: paidDeliveryState,
    attempts: z.number().int().nonnegative(),
    created_at: timestamp,
    next_attempt_at: timestamp,
    lease_expires_at: timestamp.nullable(),
    lease_observation: z.enum(["not_recorded", "not_expired", "expired"]),
    diagnostic_recorded: z.boolean(),
  })
  .strict()
  .superRefine((job, context) => {
    if ((job.lease_expires_at === null) !== (job.lease_observation === "not_recorded"))
      context.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent lease evidence" });
  });
export type BackgroundJob = z.infer<typeof backgroundJob>;

export const backgroundJobsResultObject = z
  .object({
    schema_version: z.literal("1.0"),
    family: z.literal("paid_delivery"),
    source: z.literal("store_paid_delivery_jobs"),
    scope: z.literal("paid_delivery_jobs_only"),
    jobs: z.array(backgroundJob).max(100),
    returned: z.number().int().min(0).max(100),
    limit: z.number().int().min(1).max(100),
    has_more: z.boolean(),
    next_before: z.string().min(12).max(256).nullable(),
    checked_at: timestamp,
    worker_execution_verified: z.literal(false),
    provider_delivery_verified: z.literal(false),
    note: z.string(),
  })
  .strict();
export const backgroundJobsResult = backgroundJobsResultObject.superRefine((result, context) => {
  if (
    result.returned !== result.jobs.length ||
    result.jobs.length > result.limit ||
    (result.has_more
      ? result.jobs.length !== result.limit || !result.next_before
      : result.next_before !== null) ||
    new Set(result.jobs.map((job) => job.id.toLowerCase())).size !== result.jobs.length
  )
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent job page" });
});
export type BackgroundJobsResult = z.infer<typeof backgroundJobsResult>;

function timestampMicroseconds(value: string): bigint {
  const fraction = /\.(\d+)/.exec(value)?.[1] ?? "";
  return BigInt(Date.parse(value)) * 1000n + BigInt(fraction.padEnd(6, "0").slice(3, 6));
}

/** Current persisted values, not a transition history or live worker heartbeat. */
export function projectPaidDeliveryJob(row: PaidDeliveryJobRow, checkedAt: Date): BackgroundJob {
  return backgroundJob.parse({
    id: row.id,
    kind: row.kind,
    recorded_status: row.status,
    attempts: row.attempts,
    created_at: row.created_at,
    next_attempt_at: row.next_attempt_at,
    lease_expires_at: row.lease_until,
    lease_observation:
      row.lease_until === null
        ? "not_recorded"
        : timestampMicroseconds(row.lease_until) <= BigInt(checkedAt.getTime()) * 1000n
          ? "expired"
          : "not_expired",
    diagnostic_recorded: Boolean(row.last_error),
  });
}

export const PAID_DELIVERY_STATE_LABEL: Record<BackgroundJob["recorded_status"], string> = {
  queued: "Queued · recorded",
  sending: "Sending · recorded",
  accepted: "Acceptance recorded",
  suppressed: "Suppression recorded",
  failed: "Failure recorded",
};

export const PAID_DELIVERY_STATE_NOTE: Record<BackgroundJob["recorded_status"], string> = {
  queued: "The queue records this job as waiting. Dispatch has not been verified.",
  sending:
    "The stored state is sending. A lease timestamp does not verify that a worker is running.",
  accepted: "Provider acceptance is recorded. Inbox delivery remains unverified.",
  suppressed: "Suppression is recorded. No message delivery is established.",
  failed: "A failed job is recorded. This read does not retry or send a message.",
};
