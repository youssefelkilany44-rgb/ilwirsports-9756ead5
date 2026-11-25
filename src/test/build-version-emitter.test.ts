/**
 * Runtime proof that the cross-platform repo-info emitter cannot emit a malformed
 * public/version.json or src/generated/repo-info.ts.
 *
 * This is not a source-string check — it executes the real script against a
 * scratch output root and then PARSES both artifacts. Production shipped a
 * version.json whose "branch" value contained a raw newline (a deploy checkout
 * with an unresolvable HEAD made `git rev-parse --abbrev-ref HEAD` print "HEAD"
 * on stdout *and* exit non-zero, so `$(cmd || echo fallback)` captured both
 * lines). JSON.parse rejected the result and the deployed build reported no SHA
 * at all, which is what release verification reads.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transformSync } from "esbuild";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = "scripts/bump-version.mjs";
const dirs: string[] = [];

// Outside the repo on purpose: scratch output created under the worktree root is
// visible to every other concurrently running gate that walks the tree.
const SCRATCH_PREFIX = join(tmpdir(), "bumpver-");

function emit(env: Record<string, string>) {
  const out = mkdtempSync(SCRATCH_PREFIX);
  dirs.push(out);
  const outNormalized = out.replace(/\\/g, "/");
  execFileSync(process.execPath, [SCRIPT], {
    env: { ...process.env, ...env, BUMP_VERSION_OUT_ROOT: outNormalized },
    stdio: "pipe",
  });
  return {
    versionJson: readFileSync(join(out, "public/version.json"), "utf8"),
    repoInfoTs: readFileSync(join(out, "src/generated/repo-info.ts"), "utf8"),
  };
}

afterEach(() => {
  while (dirs.length) {
    const dir = dirs.pop()!;
    if (!dir.startsWith(SCRATCH_PREFIX))
      throw new Error("Refusing to clean outside the test scratch prefix");
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("bump-version.mjs artifact emission", { timeout: 30000 }, () => {
  it("control: a normal branch round-trips into both artifacts", () => {
    const { versionJson, repoInfoTs } = emit({ GITHUB_REF_NAME: "feat/some-branch" });
    expect(JSON.parse(versionJson).branch).toBe("feat/some-branch");
    expect(repoInfoTs).toContain('BUILD_BRANCH: string = "feat/some-branch"');
  });

  // The exact shape that reached production.
  it("a two-line branch value still yields parseable JSON", () => {
    const { versionJson } = emit({ GITHUB_REF_NAME: "HEAD\n<no-branch>" });
    const parsed = JSON.parse(versionJson); // threw before the fix
    expect(parsed.branch).not.toContain("\n");
    expect(parsed.branch).toBe("<no-branch>");
  });

  it("a two-line branch value still yields parseable TypeScript", () => {
    const { repoInfoTs } = emit({ GITHUB_REF_NAME: "HEAD\n<no-branch>" });
    expect(() => transformSync(repoInfoTs, { loader: "ts" })).not.toThrow();
  });

  it("quotes and backslashes in env-supplied values cannot break out of the literals", () => {
    const { versionJson, repoInfoTs } = emit({
      GITHUB_REF_NAME: 'br"eak\\out',
      GITHUB_REPOSITORY: 'ow"ner/re\\po',
    });
    const parsed = JSON.parse(versionJson);
    expect(parsed.branch).toBe('br"eak\\out');
    expect(parsed.repo_owner).toBe('ow"ner');
    expect(() => transformSync(repoInfoTs, { loader: "ts" })).not.toThrow();
  });

  it("every emitted export sits on a single line", () => {
    const { repoInfoTs } = emit({ GITHUB_REF_NAME: "HEAD\n<no-branch>" });
    const exports = repoInfoTs.split("\n").filter((l) => l.startsWith("export const"));
    // Names, not a bare count: adding an export should be a deliberate act that
    // updates this list, and a count alone would not say which one appeared.
    expect(exports.map((l) => l.match(/^export const (\w+)/)?.[1])).toEqual([
      "REPO_OWNER",
      "REPO_NAME",
      "BUILD_SHA",
      "BUILD_SHA_SOURCE",
      "BUILD_TIMESTAMP",
      "BUILD_BRANCH",
      "BUILD_SOURCE_INTEGRITY",
    ]);
    for (const line of exports) expect(line.trimEnd().endsWith(";")).toBe(true);
  });

  it("embeds the same complete source fingerprint in the runtime module and public artifact", () => {
    const { versionJson, repoInfoTs } = emit({});
    const fingerprint = JSON.parse(versionJson).source_integrity;
    const exported = repoInfoTs.match(/^export const BUILD_SOURCE_INTEGRITY = (.+) as const;$/m);
    expect(exported).not.toBeNull();
    expect(JSON.parse(exported![1])).toEqual(fingerprint);
    expect(fingerprint).toMatchObject({
      status: "complete",
      scheme: "ilwir-runtime-source-v1",
      algorithm: "sha256",
    });
    expect(fingerprint.digest).toMatch(/^[a-f0-9]{64}$/);
  });

  it("T016: emits a 40-character SHA from git or GITHUB_SHA", () => {
    const testSha = "1a8b86b4601234567890abcdef1234567890abcd";
    const { versionJson, repoInfoTs } = emit({ GITHUB_SHA: testSha });
    const parsed = JSON.parse(versionJson);
    expect(parsed.build).toBe(testSha);
    expect(parsed.build).toHaveLength(40);
    expect(parsed.build).toMatch(/^[0-9a-f]{40}$/);
    expect(repoInfoTs).toContain(`BUILD_SHA: string = "${testSha}"`);
  });

  it("T016: git checkout emits a real 40-character SHA without env overrides", () => {
    const { versionJson } = emit({});
    const parsed = JSON.parse(versionJson);
    expect(parsed.build).toHaveLength(40);
    expect(parsed.build).toMatch(/^[0-9a-f]{40}$/);
  });
});
