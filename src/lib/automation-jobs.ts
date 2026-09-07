/**
 * The automation ledger: every side effect the store performs after the
 * authoritative database write — webhook deliveries, notifications, emails,
 * feed refreshes, marketing triggers — is a JOB with a visible state, not a
 * fire-and-forget call.
 *
 * The standing rule this module exists to enforce:
 *
 *   1. The DB write commits FIRST (order row, product row, ledger row).
 *   2. Side effects run SECOND, each through `runSideEffect`.
 *   3. A side-effect failure NEVER rolls back, rewrites, or hides the
 *      committed write. It becomes a failed job row the operator can see
 *      and retry — a paid order stays paid when the email fails.
 *
 * States mirror what an operator can act on:
 *   queued    — recorded, not yet attempted (e.g. webhook row with no outcome).
 *   running   — attempted within the last few minutes, outcome unrecorded.
 *   succeeded — the provider/action confirmed it.
 *   retrying  — failed in a way the provider will retry (rate-limited or 5xx);
 *               the failure is still shown, the retry is expected.
 *   failed    — needs a human: invalid signature, 4xx, or an error with no
 *               retry coming.
 */
export type AutomationJobState =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "retrying";

/** Minutes a job may sit outcome-less before it reads as stuck rather than live. */
export const RUNNING_WINDOW_MINUTES = 5;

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
  /** Operator words: "hitpay · payment.success", never an id. */
  name: string;
  state: AutomationJobState;
  orderId: string | null;
  /** Why it is in this state, in operator words. Never a secret. */
  detail: string;
  updatedAt: string;
};

/**
 * Map one webhook delivery to its job state.
 *
 * A rejected signature is `failed`, not `retrying`: HitPay WILL resend, but
 * the resend will fail the same way until the salt is fixed, so a human has
 * to look. Rate-limits and 5xx are `retrying`: the failure is real and shown,
 * and the retry is the provider's, not a silent background loop.
 */
export function webhookRowToJob(row: WebhookJobRow, now: Date = new Date()): AutomationJob {
  const name = `${row.provider ?? "unknown"} · ${row.event_type ?? "event"}`;
  const createdMs = Date.parse(row.created_at);
  const ageMinutes = Number.isFinite(createdMs)
    ? (now.getTime() - createdMs) / 60_000
    : Number.POSITIVE_INFINITY;

  if (row.signature_valid === false) {
    return {
      id: row.id,
      name,
      state: "failed",
      orderId: row.order_id,
      detail:
        "Signature invalid — the delivery was rejected and the order was NOT moved. " +
        "Fix the webhook salt, the resend will arrive on its own.",
      updatedAt: row.created_at,
    };
  }
  if (typeof row.http_status === "number") {
    if (row.http_status >= 200 && row.http_status < 300) {
      return {
        id: row.id,
        name,
        state: "succeeded",
        orderId: row.order_id,
        detail: `Confirmed with HTTP ${row.http_status}.`,
        updatedAt: row.created_at,
      };
    }
    if (row.http_status === 429 || row.http_status >= 500) {
      return {
        id: row.id,
        name,
        state: "retrying",
        orderId: row.order_id,
        detail:
          `HTTP ${row.http_status}${row.error ? ` — ${row.error.slice(0, 140)}` : ""}. ` +
          "The provider retries this class on its own; still listed until one succeeds.",
        updatedAt: row.created_at,
      };
    }
    return {
      id: row.id,
      name,
      state: "failed",
      orderId: row.order_id,
      detail:
        `HTTP ${row.http_status}${row.error ? ` — ${row.error.slice(0, 140)}` : ""}. ` +
        "Rejected, not retried — needs a human.",
      updatedAt: row.created_at,
    };
  }
  if (row.error) {
    return {
      id: row.id,
      name,
      state: "failed",
      orderId: row.order_id,
      detail: row.error.slice(0, 200),
      updatedAt: row.created_at,
    };
  }
  return {
    id: row.id,
    name,
    state: ageMinutes <= RUNNING_WINDOW_MINUTES ? "running" : "queued",
    orderId: row.order_id,
    detail:
      ageMinutes <= RUNNING_WINDOW_MINUTES
        ? "Received, outcome not yet recorded."
        : "Recorded, not yet attempted.",
    updatedAt: row.created_at,
  };
}

export type AutomationSummary = {
  total: number;
  succeeded: number;
  failed: number;
  retrying: number;
  running: number;
  queued: number;
};

/** Count jobs by state. A failure here is arithmetic, never a silent zero. */
export function summariseAutomationJobs(jobs: AutomationJob[]): AutomationSummary {
  const summary: AutomationSummary = {
    total: jobs.length,
    succeeded: 0,
    failed: 0,
    retrying: 0,
    running: 0,
    queued: 0,
  };
  for (const job of jobs) summary[job.state] += 1;
  return summary;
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

export type SideEffectResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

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
