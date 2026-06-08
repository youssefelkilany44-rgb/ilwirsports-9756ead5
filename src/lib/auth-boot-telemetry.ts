/**
 * Shared contract for the `ilwir:auth-boot-retry` telemetry event.
 *
 * Source of truth for BOTH:
 *   - app code: src/components/auth/AuthBootGate.tsx (event dispatcher)
 *   - E2E:      e2e/auth-boot-failure.spec.ts (consumer assertion)
 *
 * Changing the payload shape here forces both call sites and the
 * dedicated unit tests (src/test/auth-boot-retry-schema.test.ts) to
 * stay in sync — no silent drift.
 */
import { z } from "zod";

export const AUTH_BOOT_RETRY_EVENT = "ilwir:auth-boot-retry" as const;

/**
 * Strict schema: `.strict()` rejects unknown keys so we catch silent
 * payload drift (extra fields added without bumping the contract).
 */
export const AuthBootRetryDetailSchema = z
  .object({
    attempt: z.number().int().positive(),
  })
  .strict();

export type AuthBootRetryDetail = z.infer<typeof AuthBootRetryDetailSchema>;

/**
 * Validate a single payload. Throws a readable `Error` on failure so
 * the assertion in E2E and the unit-test cases share one message format.
 */
export function assertRetryPayload(detail: unknown, expectedAttempt: number): void {
  const parsed = AuthBootRetryDetailSchema.safeParse(detail);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ");
    throw new Error(`auth-boot-retry payload invalid: ${issues}`);
  }
  if (parsed.data.attempt !== expectedAttempt) {
    throw new Error(
      `auth-boot-retry attempt mismatch: expected ${expectedAttempt}, got ${parsed.data.attempt}`,
    );
  }
}

/**
 * Validate a strictly-monotonic sequence of attempts (1, 2, 3, …).
 * Used by both the unit tests and any future multi-retry E2E coverage.
 */
export function assertRetrySequence(details: readonly unknown[]): void {
  details.forEach((d, i) => assertRetryPayload(d, i + 1));
}
