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
  const expected = details.map((_, i) => ({ v: AUTH_BOOT_RETRY_SCHEMA_VERSION, attempt: i + 1 }));

  /**
   * Build a side-by-side diff. Every captured payload is printed in
   * full so reviewers see timestamps / extra keys at a glance, with
   * mismatched fields explicitly listed under each row.
   */
  const renderDiff = (failingIdx: number, reason: string): string => {
    const safeStringify = (v: unknown) => {
      try {
        return JSON.stringify(v);
      } catch {
        return String(v);
      }
    };
    const diffFields = (exp: Record<string, unknown>, got: unknown): string[] => {
      const out: string[] = [];
      const gotObj = (got ?? {}) as Record<string, unknown>;
      const keys = new Set<string>([...Object.keys(exp), ...Object.keys(gotObj)]);
      for (const k of keys) {
        const e = exp[k];
        const g = gotObj[k];
        if (safeStringify(e) !== safeStringify(g)) {
          out.push(`        • ${k}: expected=${safeStringify(e)} received=${safeStringify(g)}`);
        }
      }
      return out;
    };
    const rows = details.map((d, i) => {
      const exp = expected[i];
      const marker = i === failingIdx ? " <-- FAIL" : "";
      const head = `  [${i}]${marker}\n        expected=${safeStringify(exp)}\n        received=${safeStringify(d)}`;
      const mism = diffFields(exp, d);
      return mism.length ? `${head}\n      mismatched fields:\n${mism.join("\n")}` : head;
    });
    return `auth-boot-retry sequence invalid (${reason})\n${rows.join("\n")}`;
  };

  const seen = new Set<number>();
  for (let i = 0; i < details.length; i++) {
    const d = details[i];
    try {
      assertRetryPayload(d, i + 1);
    } catch (e) {
      throw new Error(renderDiff(i, (e as Error).message));
    }
    const attempt = (d as AuthBootRetryDetail).attempt;
    if (seen.has(attempt)) {
      throw new Error(renderDiff(i, `duplicate attempt=${attempt} already seen`));
    }
    seen.add(attempt);
  }
}
