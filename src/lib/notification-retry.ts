/**
 * Notification retry state machine with backoff and poison-pill capture (T003-032 / FR-003-032).
 */

export type NotificationDeliveryState =
  | "pending"
  | "dispatched"
  | "retryable"
  | "poison_pill";

export interface RetryEvaluationResult {
  nextState: "retryable" | "poison_pill";
  canRetry: boolean;
  nextRetryDelaySeconds: number;
  reason: string;
}

const UNRECOVERABLE_ERRORS = new Set([
  "invalid_payload",
  "unregistered_token",
  "invalid_recipient",
  "missing_fcm_token",
  "schema_violation",
]);

/**
 * Calculates exponential backoff with a hard maximum ceiling.
 */
export function computeBackoffSeconds(
  attempt: number,
  baseSeconds: number = 30,
  maxSeconds: number = 3600,
): number {
  const exponent = Math.max(0, attempt - 1);
  const backoff = baseSeconds * Math.pow(2, exponent);
  return Math.min(backoff, maxSeconds);
}

/**
 * Evaluates whether a failed notification delivery attempt should be retried or captured as a poison pill.
 */
export function evaluateRetryAttempt(
  currentAttempts: number,
  maxAttempts: number = 5,
  errorType?: string,
): RetryEvaluationResult {
  if (errorType && UNRECOVERABLE_ERRORS.has(errorType.toLowerCase())) {
    return {
      nextState: "poison_pill",
      canRetry: false,
      nextRetryDelaySeconds: 0,
      reason: `Permanent failure: ${errorType}`,
    };
  }

  if (currentAttempts >= maxAttempts) {
    return {
      nextState: "poison_pill",
      canRetry: false,
      nextRetryDelaySeconds: 0,
      reason: `Max retry attempts (${maxAttempts}) exceeded`,
    };
  }

  const nextRetryDelaySeconds = computeBackoffSeconds(currentAttempts);
  return {
    nextState: "retryable",
    canRetry: true,
    nextRetryDelaySeconds,
    reason: `Retryable failure on attempt ${currentAttempts}`,
  };
}
