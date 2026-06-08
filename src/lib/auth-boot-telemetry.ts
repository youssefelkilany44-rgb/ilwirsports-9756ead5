/**
 * Shared contract for the `ilwir:auth-boot-retry` telemetry event.
 *
 * Source of truth for BOTH:
 *   - app code: src/components/auth/AuthBootGate.tsx (event dispatcher)
 *   - E2E:      e2e/auth-boot-failure.spec.ts (consumer assertion)
 *
 * Versioning: bump `AUTH_BOOT_RETRY_SCHEMA_VERSION` whenever the payload
 * shape changes in a breaking way. Both producer and consumer assert the
 * version they see, so a stale listener (or a stale app shipped against a
 * new spec) fails loudly instead of silently mis-parsing.
 */
import { z } from "zod";

export const AUTH_BOOT_RETRY_EVENT = "ilwir:auth-boot-retry" as const;
export const AUTH_BOOT_RETRY_SCHEMA_VERSION = 1 as const;

/**
 * Strict schema (`.strict()` rejects unknown keys) — catches silent
 * payload drift. `v` carries the schema version this payload was
 * produced against; consumers MUST verify it matches the version they
 * were compiled with.
 */
export const AuthBootRetryDetailSchema = z
  .object({
    v: z.literal(AUTH_BOOT_RETRY_SCHEMA_VERSION),
    attempt: z.number().int().positive(),
  })
  .strict();

export type AuthBootRetryDetail = z.infer<typeof AuthBootRetryDetailSchema>;

/**
 * Build a fully-formed payload — the only sanctioned way for app code
 * to emit the event, so the version stamp is never forgotten.
 */
export function buildRetryDetail(attempt: number): AuthBootRetryDetail {
  return AuthBootRetryDetailSchema.parse({ v: AUTH_BOOT_RETRY_SCHEMA_VERSION, attempt });
}

/**
 * Validate a single payload. Throws a readable `Error` on failure so
 * the assertion in E2E and the unit-test cases share one message format.
 *
 * Version-mismatch errors are surfaced explicitly (instead of as a
 * generic "invalid literal") so reviewers immediately see which side
 * is out of date.
 */
export function assertRetryPayload(detail: unknown, expectedAttempt: number): void {
  if (detail && typeof detail === "object" && "v" in detail) {
    const seenVersion = (detail as { v: unknown }).v;
    if (seenVersion !== AUTH_BOOT_RETRY_SCHEMA_VERSION) {
      throw new Error(
        `auth-boot-retry schema version mismatch: consumer expects v${AUTH_BOOT_RETRY_SCHEMA_VERSION}, payload is v${String(
          seenVersion,
        )} — bump consumer or producer to match`,
      );
    }
  }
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
 * Fails with a precise message naming the offending index so a gap
 * (1,3) or duplicate (1,1) is impossible to confuse for either side.
 */
export function assertRetrySequence(details: readonly unknown[]): void {
  const seen = new Set<number>();
  details.forEach((d, i) => {
    assertRetryPayload(d, i + 1); // also checks version + shape
    const attempt = (d as AuthBootRetryDetail).attempt;
    if (seen.has(attempt)) {
      throw new Error(
        `auth-boot-retry duplicate attempt at index ${i}: attempt=${attempt} already seen`,
      );
    }
    seen.add(attempt);
  });
}
