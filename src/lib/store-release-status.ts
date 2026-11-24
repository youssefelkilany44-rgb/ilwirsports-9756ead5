import { z } from "zod";

const commitSha = z
  .string()
  .length(40)
  .regex(/^[a-f0-9]{40}$/i);
const sourceDigest = z
  .string()
  .length(64)
  .regex(/^[a-f0-9]{64}$/i);

export const releaseStatusInputSchema = z
  .object({
    expected_commit_sha: commitSha.optional(),
    expected_source_digest: sourceDigest.optional(),
  })
  .strict();
export type ReleaseStatusInput = z.infer<typeof releaseStatusInputSchema>;

const completeSnapshot = z
  .object({
    status: z.literal("complete"),
    scheme: z.literal("ilwir-runtime-source-v1"),
    algorithm: z.literal("sha256"),
    digest: sourceDigest,
    files: z.number().int().positive().max(1_000_000),
  })
  .strict();

const pinComparison = z.enum(["not_requested", "match", "mismatch", "unavailable"]);
export const releaseStatusSchema = z
  .object({
    schema_version: z.literal("1.0.0"),
    request_id: z.string().uuid(),
    checked_at_utc: z.string().datetime(),
    evidence_scope: z.literal("build_metadata_from_executing_handler"),
    commit: z
      .object({
        state: z.enum(["reported", "unavailable"]),
        sha: commitSha.nullable(),
        source: z.enum(["git", "env", "unknown"]),
      })
      .strict(),
    source_snapshot: z.discriminatedUnion("state", [
      z
        .object({
          state: z.literal("reported"),
          scheme: z.literal("ilwir-runtime-source-v1"),
          algorithm: z.literal("sha256"),
          digest: sourceDigest,
          files: z.number().int().positive().max(1_000_000),
        })
        .strict(),
      z
        .object({
          state: z.literal("unavailable"),
          scheme: z.literal("ilwir-runtime-source-v1"),
          algorithm: z.literal("sha256"),
          digest: z.null(),
          files: z.null(),
          reason: z.enum(["not_emitted", "incomplete_or_invalid"]),
        })
        .strict(),
    ]),
    comparison: z
      .object({
        basis: z.literal("caller_supplied_pins_against_reported_metadata"),
        commit_sha: pinComparison,
        source_digest: pinComparison,
      })
      .strict(),
    evidence_limits: z
      .object({
        metadata_freshness: z.literal("not_independently_verified"),
        built_asset_contents: z.literal("not_verified"),
        remote_main: z.literal("not_observed"),
        lovable_import: z.literal("not_observed"),
        deployment: z.literal("not_observed"),
        database_migrations: z.literal("not_checked"),
        backup_recovery: z.literal("not_checked"),
        browser_acceptance: z.literal("not_checked"),
      })
      .strict(),
    next_checks: z.array(z.string()).length(4),
  })
  .strict();
export type StoreReleaseStatus = z.infer<typeof releaseStatusSchema>;

function comparePin(expected: string | undefined, actual: string | null) {
  if (expected === undefined) return "not_requested" as const;
  if (actual === null) return "unavailable" as const;
  return expected.toLowerCase() === actual.toLowerCase()
    ? ("match" as const)
    : ("mismatch" as const);
}

/**
 * Project only the version emitter's allow-listed fields. These are reported
 * source metadata, never a provider deployment receipt or release approval.
 * In particular, the emitter's old timestamp/branch fallbacks are not freshness
 * evidence and neither arbitrary module exports nor process.env are returned.
 */
export function projectStoreReleaseStatus(
  metadata: unknown,
  input: ReleaseStatusInput = {},
): StoreReleaseStatus {
  const expected = releaseStatusInputSchema.parse(input);
  const record =
    metadata !== null && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {};
  const parsedCommit = commitSha.safeParse(record.BUILD_SHA);
  const origin = record.BUILD_SHA_SOURCE;
  const sha =
    parsedCommit.success && (origin === "git" || origin === "env")
      ? parsedCommit.data.toLowerCase()
      : null;
  const snapshot = completeSnapshot.safeParse(record.BUILD_SOURCE_INTEGRITY);
  const digest = snapshot.success ? snapshot.data.digest.toLowerCase() : null;

  return releaseStatusSchema.parse({
    schema_version: "1.0.0",
    request_id: crypto.randomUUID(),
    checked_at_utc: new Date().toISOString(),
    evidence_scope: "build_metadata_from_executing_handler",
    commit: {
      state: sha ? "reported" : "unavailable",
      sha,
      source: sha ? origin : "unknown",
    },
    source_snapshot: snapshot.success
      ? {
          state: "reported",
          scheme: snapshot.data.scheme,
          algorithm: snapshot.data.algorithm,
          digest,
          files: snapshot.data.files,
        }
      : {
          state: "unavailable",
          scheme: "ilwir-runtime-source-v1",
          algorithm: "sha256",
          digest: null,
          files: null,
          reason:
            record.BUILD_SOURCE_INTEGRITY === undefined ? "not_emitted" : "incomplete_or_invalid",
        },
    comparison: {
      basis: "caller_supplied_pins_against_reported_metadata",
      commit_sha: comparePin(expected.expected_commit_sha, sha),
      source_digest: comparePin(expected.expected_source_digest, digest),
    },
    evidence_limits: {
      metadata_freshness: "not_independently_verified",
      built_asset_contents: "not_verified",
      remote_main: "not_observed",
      lovable_import: "not_observed",
      deployment: "not_observed",
      database_migrations: "not_checked",
      backup_recovery: "not_checked",
      browser_acceptance: "not_checked",
    },
    next_checks: [
      "Compare these reported pins with the reviewed checkout using the same source digest scheme.",
      "Read current GitHub main and Lovable imported SHA separately; this handler does not query either provider.",
      "Verify the original deployment receipt, both public domains, served assets and authenticated behavior.",
      "Verify target migration history and definitions plus an actual backup or recovery receipt before activation.",
    ],
  });
}
