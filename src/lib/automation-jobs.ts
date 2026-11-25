import { z } from "zod";

/** A projection of mixed observations, never a durable job or delivery ledger. */
export type AutomationJobState = "observed" | "failed" | "unknown";

/** Recency affects wording only. It never establishes execution or a pending retry. */
export const RUNNING_WINDOW_MINUTES = 5;
export const WEBHOOK_OBSERVATION_SOURCE = "webhook_events" as const;
export const WEBHOOK_OBSERVATION_DIRECTION = "inbound_and_internal_observations" as const;
export const WEBHOOK_OBSERVATION_NOTE =
  "This ledger mixes inbound requests and internal records without trusted per-row provenance. " +
  "Counts are observation rows; delivery, payment, fulfilment and background-job outcomes require separate evidence.";

/** A webhook_events row, projected to the fields the mapping needs. */
export type WebhookJobRow = {
  id: string;
  provider: string | null;
  event_type: string | null;
  order_id: string | null;
  signature_valid: boolean | null;
  http_status: number | null;
  error: string | null;
  created_at: string;
};

export type AutomationJob = {
  id: string;
  /** Bounded provider/event labels, never arbitrary diagnostic text. */
  name: string;
  state: AutomationJobState;
  origin: "unverified";
  signatureValid: boolean | null;
  httpStatus: number | null;
  evidence:
    | "invalid_signature"
    | "http_error"
    | "internal_failure_note"
    | "secondary_signature_note"
    | "diagnostic_note"
    | "recorded_status"
    | "incomplete";
  orderId: string | null;
  /** Why it is in this state, in operator words. Never a secret. */
  detail: string;
  updatedAt: string;
};

const recognizedEvents = new Set([
  "completed",
  "succeeded",
  "charged",
  "active",
  "failed",
  "past_due",
  "cancelled",
  "canceled",
  "expired",
  "refunded",
  "partially_refunded",
  "pending",
  "payment_request.completed",
  "payment_request.failed",
  "payment.success",
  "payment.succeeded",
]);

// The current writer records the variable name and slot, never a salt value.
// The exact anchored format prevents a longer diagnostic from being dismissed
// just because it begins with this informational marker.
const secondarySignatureNote =
  /^signature_verified_with_secondary_salt:HITPAY_[A-Z_]+(?:\[\d+\])?:salt_slot=(?:active|standby)$/;

/** Map recorded facts; an HTTP 2xx plus signature=true is still not job success. */
export function webhookRowToJob(row: WebhookJobRow, now: Date = new Date()): AutomationJob {
  const event =
    row.event_type === null
      ? "event"
      : recognizedEvents.has(row.event_type)
        ? row.event_type
        : "unclassified";
  const name = `${row.provider === "hitpay" ? "hitpay" : "unverified provider"} · ${event}`;
  const createdAtMs = row.created_at ? Date.parse(row.created_at) : Number.NaN;
  const ageMinutes = Number.isFinite(createdAtMs)
    ? (now.getTime() - createdAtMs) / 60_000
    : Number.POSITIVE_INFINITY;

  const httpStatus =
    Number.isInteger(row.http_status) &&
    row.http_status !== null &&
    row.http_status >= 100 &&
    row.http_status <= 599
      ? row.http_status
      : null;
  const signatureValid = typeof row.signature_valid === "boolean" ? row.signature_valid : null;
  const base = {
    id: row.id,
    name,
    origin: "unverified" as const,
    signatureValid,
    httpStatus,
    orderId: row.order_id,
    updatedAt: row.created_at,
  };
  const project = (
    state: AutomationJobState,
    evidence: AutomationJob["evidence"],
    detail: string,
  ): AutomationJob => ({ ...base, state, evidence, detail });
  if (signatureValid === false)
    return project(
      "failed",
      "invalid_signature",
      "This observation records an invalid signature. Check the current order and payment records separately; this row does not establish whether they changed.",
    );
  if (httpStatus !== null && httpStatus >= 400)
    return project(
      "failed",
      "http_error",
      `This observation records HTTP ${httpStatus}. Provider origin, retry scheduling and the overall execution outcome are unverified.`,
    );
  if (row.provider === "hitpay" && /^step_failed:[a-z0-9_]+:/.test(row.error ?? ""))
    return project(
      "failed",
      "internal_failure_note",
      "An internal-step failure was recorded. The row does not establish the overall job outcome or schedule a retry.",
    );
  if (row.error) {
    if (
      row.provider === "hitpay" &&
      signatureValid === true &&
      httpStatus !== null &&
      httpStatus >= 200 &&
      httpStatus < 300 &&
      secondarySignatureNote.test(row.error)
    )
      return project(
        "observed",
        "secondary_signature_note",
        `Informational note: verification with a secondary configured salt was recorded, with signature valid and HTTP ${httpStatus}. Origin and execution outcome remain unverified.`,
      );
    return project(
      "unknown",
      "diagnostic_note",
      "A diagnostic note was recorded. Its presence alone does not establish a failure or a completed operation. Review authoritative order and payment records separately.",
    );
  }
  if (httpStatus !== null && httpStatus >= 200 && httpStatus < 300)
    return signatureValid === true
      ? project(
          "observed",
          "recorded_status",
          `Signature valid and HTTP ${httpStatus} were recorded. Origin, delivery, payment and job completion remain unverified.`,
        )
      : project(
          "unknown",
          "incomplete",
          `HTTP ${httpStatus} was recorded; signature verification and execution outcome are unknown.`,
        );
  if (httpStatus !== null)
    return project(
      "unknown",
      "incomplete",
      `HTTP ${httpStatus} was recorded without a final response outcome. Origin and execution are unverified.`,
    );
  return project(
    "unknown",
    "incomplete",
    ageMinutes >= 0 && ageMinutes <= RUNNING_WINDOW_MINUTES
      ? "The observation is recent; a response outcome is not yet recorded. Execution and retry state are unknown."
      : "A response outcome was not recorded; execution and retry state are unknown.",
  );
}

export type AutomationSummary = {
  total: number;
  observed: number;
  failed: number;
  unknown: number;
};

/** Counts refer only to supplied observation rows, never unique deliveries or jobs. */
export function summariseAutomationJobs(jobs: AutomationJob[]): AutomationSummary {
  const summary: AutomationSummary = {
    total: jobs.length,
    observed: 0,
    failed: 0,
    unknown: 0,
  };
  for (const job of jobs) summary[job.state] += 1;
  return summary;
}

const webhookObservationRow = z.object({
  id: z.string().uuid(),
  provider: z.string().nullable(),
  event_type: z.string().nullable(),
  order_id: z.string().uuid().nullable(),
  signature_valid: z.boolean().nullable(),
  http_status: z.number().nullable(),
  error: z.string().nullable(),
  created_at: z.string().datetime({ offset: true }),
});

/** Null, partial or duplicate results cannot masquerade as an empty observation page. */
export function parseWebhookObservationRows(value: unknown, maximum: number): WebhookJobRow[] {
  const result = webhookObservationRow.array().max(maximum).safeParse(value);
  if (!result.success || new Set(result.data.map((row) => row.id)).size !== result.data.length)
    throw new Error("AUTOMATION_OBSERVATIONS_INVALID");
  return result.data;
}

export function webhookObservationHealth(rows: WebhookJobRow[], hasMore: boolean) {
  const jobs = rows.map((row) => webhookRowToJob(row));
  const summary = summariseAutomationJobs(jobs);
  const invalid = rows.filter((row) => row.signature_valid === false).length;
  const verified = rows.filter((row) => row.signature_valid === true).length;
  const scope = `${rows.length} returned observation rows from the last 24 hours${hasMore ? "; more rows exist beyond this sample" : ""}`;
  return {
    signature: {
      state: invalid > 0 ? ("fail" as const) : ("unknown" as const),
      actual:
        rows.length === 0
          ? "No observation rows were returned for the last 24 hours. Provider traffic and signature health are unverified."
          : `${invalid} record invalid signatures; ${verified} record valid signatures, among ${scope}. Per-row origin is unverified; order and payment state require separate evidence.`,
    },
    outcome: {
      state: summary.failed > 0 ? ("fail" as const) : ("unknown" as const),
      actual:
        rows.length === 0
          ? "No observation rows were returned for the last 24 hours. Background-job execution is unverified."
          : `${summary.observed} status observations · ${summary.failed} recorded failures · ${summary.unknown} unknown, among ${scope}. Rows are not distinct deliveries or jobs; payment, fulfilment and execution require separate evidence.`,
    },
  };
}

/**
 * Backoff for operator-initiated retries: 5 minutes, doubling, capped at a
 * day. Attempt 0 has never run, so it is due immediately (epoch + 0).
 */
export function nextRetryAt(failedAt: Date, attempt: number): Date {
  if (attempt <= 0) return new Date(failedAt.getTime());
  const capped = Math.min(attempt, 16);
  const delayMs = Math.min(5 * 60_000 * 2 ** (capped - 1), 24 * 3_600_000);
  return new Date(failedAt.getTime() + delayMs);
}

export type SideEffectResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Run one post-commit side effect so it can never unwind the write above it.
 *
 * Returns a discriminated result instead of throwing: callers record the
 * failure as a job row and move on. The error string is operator-safe (no
 * stack, capped length); the full error is logged server-side with the tag.
 */
export async function runSideEffect<T>(
  fn: () => Promise<T>,
  tag: string,
): Promise<SideEffectResult<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`Non-fatal [${tag}]: side effect failed`, e);
    return { ok: false, error: message.slice(0, 300) || "unknown error" };
  }
}
