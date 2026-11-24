import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  projectStoreReleaseStatus,
  releaseStatusInputSchema,
  releaseStatusSchema,
} from "@/lib/store-release-status";
import { readStoreReleaseStatus } from "@/lib/store-release-status.server";

const sha = "a".repeat(40);
const digest = "b".repeat(64);
const snapshot = {
  status: "complete",
  scheme: "ilwir-runtime-source-v1",
  algorithm: "sha256",
  digest,
  files: 2500,
};
const metadata = {
  BUILD_SHA: sha,
  BUILD_SHA_SOURCE: "git",
  BUILD_SOURCE_INTEGRITY: snapshot,
};

describe("executing release metadata evidence", () => {
  it("reports only allowed metadata and never upgrades matched pins to deployment proof", () => {
    const result = projectStoreReleaseStatus(
      {
        ...metadata,
        SECRET: "PRIVATE_SECRET",
        BUILD_BRANCH: "private-branch",
        BUILD_TIMESTAMP: 1,
        arbitrary_deploy_status: "deployed",
      },
      { expected_commit_sha: sha, expected_source_digest: digest },
    );
    expect(result.comparison).toEqual({
      basis: "caller_supplied_pins_against_reported_metadata",
      commit_sha: "match",
      source_digest: "match",
    });
    expect(result.evidence_limits).toEqual({
      metadata_freshness: "not_independently_verified",
      built_asset_contents: "not_verified",
      remote_main: "not_observed",
      lovable_import: "not_observed",
      deployment: "not_observed",
      database_migrations: "not_checked",
      backup_recovery: "not_checked",
      browser_acceptance: "not_checked",
    });
    expect(result.source_snapshot).toMatchObject({ state: "reported", digest, files: 2500 });
    expect(JSON.stringify(result)).not.toMatch(
      /PRIVATE_SECRET|private-branch|arbitrary_deploy_status/,
    );
    expect(releaseStatusSchema.safeParse(result).success).toBe(true);
  });

  it("compares uppercase caller pins without changing the reported identity", () => {
    const result = projectStoreReleaseStatus(metadata, {
      expected_commit_sha: sha.toUpperCase(),
      expected_source_digest: digest.toUpperCase(),
    });
    expect(result.comparison.commit_sha).toBe("match");
    expect(result.comparison.source_digest).toBe("match");
    expect(result.commit.sha).toBe(sha);
  });

  it("makes stale/mismatched pins explicit rather than reporting the expected release", () => {
    const result = projectStoreReleaseStatus(metadata, {
      expected_commit_sha: "c".repeat(40),
      expected_source_digest: "d".repeat(64),
    });
    expect(result.comparison.commit_sha).toBe("mismatch");
    expect(result.comparison.source_digest).toBe("mismatch");
    expect(result.commit.sha).toBe(sha);
  });

  it("does not call an absent comparison a match", () => {
    expect(projectStoreReleaseStatus(metadata).comparison).toMatchObject({
      commit_sha: "not_requested",
      source_digest: "not_requested",
    });
  });

  it.each([null, undefined, [], {}, { BUILD_SHA: "unknown", BUILD_SHA_SOURCE: "git" }])(
    "keeps missing or malformed metadata unavailable: %j",
    (raw) => {
      const result = projectStoreReleaseStatus(raw, {
        expected_commit_sha: sha,
        expected_source_digest: digest,
      });
      expect(result.commit).toEqual({ state: "unavailable", sha: null, source: "unknown" });
      expect(result.source_snapshot).toMatchObject({
        state: "unavailable",
        digest: null,
        files: null,
      });
      expect(result.comparison).toMatchObject({
        commit_sha: "unavailable",
        source_digest: "unavailable",
      });
    },
  );

  it("preserves a complete gitless fingerprint without inventing a Git SHA", () => {
    const result = projectStoreReleaseStatus(
      {
        ...metadata,
        BUILD_SHA: "unknown",
        BUILD_SHA_SOURCE: "unknown",
      },
      { expected_commit_sha: sha, expected_source_digest: digest },
    );
    expect(result.commit.sha).toBeNull();
    expect(result.comparison.commit_sha).toBe("unavailable");
    expect(result.comparison.source_digest).toBe("match");
  });

  it.each([
    { ...snapshot, status: "unverifiable" },
    { ...snapshot, scheme: "foreign-scheme" },
    { ...snapshot, algorithm: "sha1" },
    { ...snapshot, digest: "bad" },
    { ...snapshot, files: 0 },
    { ...snapshot, files: 2.5 },
    { ...snapshot, files: 1_000_001 },
    { ...snapshot, extra_secret: "PRIVATE_SECRET" },
  ])("rejects incomplete or incompatible source snapshots: %j", (raw) => {
    const result = projectStoreReleaseStatus(
      {
        ...metadata,
        BUILD_SOURCE_INTEGRITY: raw,
      },
      { expected_source_digest: digest },
    );
    expect(result.source_snapshot).toEqual({
      state: "unavailable",
      scheme: "ilwir-runtime-source-v1",
      algorithm: "sha256",
      digest: null,
      files: null,
      reason: "incomplete_or_invalid",
    });
    expect(result.comparison.source_digest).toBe("unavailable");
    expect(JSON.stringify(result)).not.toContain("PRIVATE_SECRET");
  });

  it("refuses an unrecognized or missing commit origin even with a plausible SHA", () => {
    for (const origin of [undefined, "unknown", "public_version_fetch", "PRIVATE_SECRET"]) {
      const result = projectStoreReleaseStatus({ ...metadata, BUILD_SHA_SOURCE: origin });
      expect(result.commit).toEqual({ state: "unavailable", sha: null, source: "unknown" });
    }
  });

  it.each([
    { expected_commit_sha: "unknown" },
    { expected_commit_sha: sha + "\n" },
    { expected_source_digest: "https://example.invalid/" },
    { expected_source_digest: "a".repeat(65) },
    { deployment: "passed" },
  ])("validates exact bounded input pins: %j", (input) => {
    expect(releaseStatusInputSchema.safeParse(input).success).toBe(false);
  });

  it("the actual reader matches its generated module or explicitly reports it absent", () => {
    const file = resolve("src/generated/repo-info.ts");
    const result = readStoreReleaseStatus();
    if (!existsSync(file)) {
      expect(result.commit.state).toBe("unavailable");
      expect(result.source_snapshot).toMatchObject({ state: "unavailable", reason: "not_emitted" });
      return;
    }
    const source = readFileSync(file, "utf8");
    const embedded = source.match(/^export const BUILD_SOURCE_INTEGRITY = (.+) as const;$/m);
    if (!embedded) {
      expect(result.source_snapshot).toMatchObject({ state: "unavailable", reason: "not_emitted" });
      return;
    }
    const expected = JSON.parse(embedded[1]);
    expect(result.source_snapshot).toMatchObject({
      state: "reported",
      scheme: expected.scheme,
      algorithm: expected.algorithm,
      digest: expected.digest,
      files: expected.files,
    });
  });

  it("the actual server reader performs no HTTP lookup or static version fetch", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const result = readStoreReleaseStatus();
      expect(releaseStatusSchema.safeParse(result).success).toBe(true);
      expect(result.evidence_scope).toBe("build_metadata_from_executing_handler");
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
