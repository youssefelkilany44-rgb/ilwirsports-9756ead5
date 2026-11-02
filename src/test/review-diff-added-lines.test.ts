import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const require = createRequire(import.meta.url);
const { collectAddedLines, chunkPathspecs } = require("../../scripts/review-diff-added-lines.cjs") as {
  collectAddedLines: (input: {
    base: string;
    files: string[];
    cwd: string;
    runGit?: (args: string[], cwd: string) => string;
  }) => Map<string, Array<{ n: number; text: string }>>;
  chunkPathspecs: (files: string[]) => Array<Array<{ file: string; pathspec: string }>>;
};

const TEMP_PREFIX = path.resolve(os.tmpdir());
let repo = "";

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8" });
}

function writeRepoFile(relativePath: string, lines: string[]): void {
  const absolutePath = path.join(repo, ...relativePath.split("/"));
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.writeFileSync(absolutePath, `${lines.join("\n")}\n`);
}

function legacyAddedLines(base: string, file: string): Array<{ n: number; text: string }> {
  const diff = git(["diff", "-U0", base, "--", file]);
  const added: Array<{ n: number; text: string }> = [];
  let lineNumber = 0;
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
    if (hunk) {
      lineNumber = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+") && !line.startsWith("+++")) added.push({ n: lineNumber++, text: line.slice(1) });
    else if (!line.startsWith("-")) lineNumber += 1;
  }
  return added;
}

beforeEach(() => {
  repo = fs.mkdtempSync(path.join(TEMP_PREFIX, "review-diff-added-lines-"));
  git(["init", "--quiet"]);
  git(["config", "user.email", "review-diff@example.invalid"]);
  git(["config", "user.name", "review-diff-test"]);
  git(["config", "core.autocrlf", "false"]);

  writeRepoFile("src/regular.ts", ["one", "two", "three", "four", "five", "six", "seven", "eight"]);
  writeRepoFile("src/name $ [brackets] space.ts", ["alpha", "beta", "gamma", "delta"]);
  writeRepoFile("src/deleted.ts", ["deleted control"]);
  git(["add", "--all"]);
  git(["commit", "--quiet", "-m", "base"]);

  // A committed change must be included alongside staged and unstaged edits.
  writeRepoFile("src/regular.ts", ["one", "TWO", "three", "four", "five", "six", "seven", "eight"]);
  git(["add", "src/regular.ts"]);
  git(["commit", "--quiet", "-m", "committed edit"]);
});

afterEach(() => {
  if (
    repo &&
    path.dirname(path.resolve(repo)) === TEMP_PREFIX &&
    path.basename(repo).startsWith("review-diff-added-lines-")
  ) {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

describe("review-diff added-line batching", () => {
  it("preserves per-path findings for rename paths, multiple hunks, and staged plus unstaged edits in two git calls", () => {
    const base = git(["rev-list", "--max-parents=0", "HEAD"]).trim();

    // Keep a staged change and a separate unstaged change to the same file.
    writeRepoFile("src/regular.ts", ["one", "TWO", "three", "FOUR", "five", "six", "seven", "EIGHT", "tail"]);
    git(["add", "src/regular.ts"]);
    writeRepoFile("src/regular.ts", ["one", "TWO", "three", "FOUR", "five", "SIX", "seven", "EIGHT", "tail"]);

    // A pathspec-filtered diff treats the renamed destination as a new file;
    // the batched scanner must keep that historic behavior for rule parity.
    fs.renameSync(
      path.join(repo, "src/name $ [brackets] space.ts"),
      path.join(repo, "src/renamed $ [brackets] space.ts"),
    );
    writeRepoFile("src/renamed $ [brackets] space.ts", ["alpha", "BETA", "gamma", "delta", "tail"]);
    fs.rmSync(path.join(repo, "src/deleted.ts"));
    git(["add", "--all"]);

    const gitCalls: string[][] = [];
    const result = collectAddedLines({
      base,
      cwd: repo,
      files: ["src/renamed $ [brackets] space.ts", "src/regular.ts"],
      runGit: (args, cwd) => {
        gitCalls.push(args);
        return execFileSync("git", args, { cwd, encoding: "utf8" });
      },
    });

    expect(gitCalls).toHaveLength(2);
    expect(result.get("src/regular.ts")).toEqual([
      { n: 2, text: "TWO" },
      { n: 4, text: "FOUR" },
      { n: 6, text: "SIX" },
      { n: 8, text: "EIGHT" },
      { n: 9, text: "tail" },
    ]);
    expect(result.get("src/renamed $ [brackets] space.ts")).toEqual([
      { n: 1, text: "alpha" },
      { n: 2, text: "BETA" },
      { n: 3, text: "gamma" },
      { n: 4, text: "delta" },
      { n: 5, text: "tail" },
    ]);
    expect(result.has("src/deleted.ts")).toBe(false);
    expect(result.get("src/regular.ts")?.map((line) => line.text)).not.toContain("three");
    expect(result.get("src/regular.ts")).toEqual(legacyAddedLines(base, "src/regular.ts"));
    expect(result.get("src/renamed $ [brackets] space.ts")).toEqual(
      legacyAddedLines(base, "src/renamed $ [brackets] space.ts"),
    );
  });

  it("collects 600 changed paths with two Git calls per bounded path batch", () => {
    const files = Array.from(
      { length: 600 },
      (_, index) => `src/generated/candidate-file-${String(index).padStart(4, "0")}-review.ts`,
    );
    let gitCalls = 0;
    const result = collectAddedLines({
      base: "base",
      cwd: repo,
      files,
      runGit: (args) => {
        gitCalls += 1;
        const pathspecs = args.slice(args.indexOf("--") + 1);
        const batchFiles = pathspecs.map((pathspec) => pathspec.slice(":(literal)".length));
        if (args.includes("-z")) return `${batchFiles.join("\0")}\0`;
        return batchFiles
          .map((file) => [
            `diff --git a/${file} b/${file}`,
            `--- a/${file}`,
            `+++ b/${file}`,
            "@@ -0,0 +1 @@",
            "+release-scan-positive",
          ].join("\n"))
          .join("\n");
      },
    });

    const batches = chunkPathspecs(files);
    expect(gitCalls).toBe(batches.length * 2);
    expect(gitCalls).toBeLessThan(20);
    expect(gitCalls).toBeLessThan(files.length);
    expect(result.size).toBe(600);
    expect(result.get(files[0])).toEqual([{ n: 1, text: "release-scan-positive" }]);
    expect(result.get(files[599])).toEqual([{ n: 1, text: "release-scan-positive" }]);
  });

  it("keeps JSON rule findings limited to added lines with positive and negative controls", () => {
    const workspace = process.cwd();
    for (const relativePath of [
      "scripts/review-diff.cjs",
      "scripts/review-diff-added-lines.cjs",
      "scripts/review-diff-paths.cjs",
    ]) {
      const target = path.join(repo, relativePath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(workspace, relativePath), target);
    }
    fs.writeFileSync(path.join(repo, "package.json"), JSON.stringify({ dependencies: {} }));
    writeRepoFile("src/integrations/supabase/previewAuthStorage.ts", [
      "const revisions = new Map<string, number>();",
      "revision(key) !== startedAt;",
    ]);
    writeRepoFile("src/lib/ssr-error-sanitizer.ts", ["if (response.status < 500) {"]);
    writeRepoFile("src/positive.ts", ["export const candidate = true;"]);
    const legacyImport = ["import legacy", "from", '"release-scan-preexisting-missing-package";'].join(" ");
    const missingImport = ["import missing", "from", '"release-scan-positive-missing-package";'].join(" ");
    writeRepoFile("src/negative.ts", [
      legacyImport,
      "export const legacyImportIsBaseline = Boolean(legacy);",
    ]);
    git(["add", "--all"]);
    git(["commit", "--quiet", "-m", "synthetic scanner baseline"]);
    const base = git(["rev-parse", "HEAD"]).trim();

    writeRepoFile("src/positive.ts", [
      missingImport,
      "export const candidate = Boolean(missing);",
    ]);
    writeRepoFile("src/negative.ts", [
      legacyImport,
      "export const legacyImportIsBaseline = Boolean(legacy);",
      "// Existing import remains unchanged and is not re-reported.",
    ]);

    const run = spawnSync(process.execPath, ["scripts/review-diff.cjs", "--base", base, "--json"], {
      cwd: repo,
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    const result = JSON.parse(run.stdout) as {
      findings: Array<{ rule: string; file: string; severity: string }>;
    };
    expect(result.findings).toEqual([
      expect.objectContaining({
        rule: "R1-undeclared-dependency",
        file: "src/positive.ts",
        severity: "critical",
      }),
    ]);
    expect(result.findings.some((finding) => finding.file === "src/negative.ts")).toBe(false);
  });
});
