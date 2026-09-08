/**
 * Read-only projection of recorded webhook delivery outcomes. This is not a
 * durable side-effect ledger or retry worker. A verified 2xx acknowledges a
 * delivery, not payment fulfillment; absent evidence remains unknown.
 */
export type AutomationJobState = "queued" | "running" | "succeeded" | "failed" | "retrying" | "unknown";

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
 * No delivery row proves a scheduled retry. Errors remain failed until there
 * is a recorded successful delivery; missing outcomes are unknown.
 */
export function webhookRowToJob(row: WebhookJobRow, now: Date = new Date()): AutomationJob {
  const name = `${row.provider ?? "unknown"} · ${row.event_type ?? "event"}`;
  // How long ago this delivery arrived, in minutes. An unparseable or absent
  // timestamp is treated as OLD, not as "just received": the difference is the
  // difference between "give it a moment" and "nobody recorded what happened",
  // and an operator must never be told to wait for something already stale.
  const createdAtMs = row.created_at ? Date.parse(row.created_at) : Number.NaN;
  const ageMinutes = Number.isFinite(createdAtMs)
    ? (now.getTime() - createdAtMs) / 60_000
    : Number.POSITIVE_INFINITY;

  if (row.signature_valid === false) {
    return {
      id: row.id,
      name,
      state: "failed",
      orderId: row.order_id,
      detail:
        "Signature invalid — the delivery was rejected and the order was NOT moved. " +
        "Check the provider configuration and delivery history before retrying.",
      updatedAt: row.created_at,
    };
  }
  if (row.error) {
    return { id: row.id, name, state: "failed", orderId: row.order_id,
      detail: row.error.slice(0, 200), updatedAt: row.created_at };
  }
  if (typeof row.http_status === "number") {
    if (row.http_status >= 200 && row.http_status < 300) {
      return {
        id: row.id,
        name,
        state: row.signature_valid === true ? "succeeded" : "unknown",
        orderId: row.order_id,
        detail: row.signature_valid === true
          ? `Delivery acknowledged with HTTP ${row.http_status}. Check the order for payment and fulfilment state.`
          : `HTTP ${row.http_status}; signature verification was not recorded.`,
        updatedAt: row.created_at,
      };
    }
    if (row.http_status === 429 || row.http_status >= 500) {
      return {
        id: row.id,
        name,
        state: "failed",
        orderId: row.order_id,
        detail:
          `HTTP ${row.http_status}${row.error ? ` — ${row.error.slice(0, 140)}` : ""}. ` +
          "Retry scheduling is not recorded here. Check provider delivery history.",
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
        "Rejected. Check provider delivery history before retrying.",
      updatedAt: row.created_at,
    };
  }
  return {
    id: row.id,
    name,
    state: "unknown",
    orderId: row.order_id,
    detail:
      ageMinutes <= RUNNING_WINDOW_MINUTES
        ? "Received, outcome not yet recorded."
        : "Delivery outcome was not recorded; execution and retry state are unknown.",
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
  unknown: number;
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
    unknown: 0,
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
