const { execFileSync } = require("node:child_process");

const MAX_DIFF_BYTES = 64 * 1024 * 1024;
const MAX_PATHSPEC_BATCH_CHARS = 12 * 1024;

function collectAddedLines({ base, files, cwd, runGit = defaultRunGit }) {
  const result = new Map(files.map((file) => [file, []]));
  if (files.length === 0) return result;

  // Use literal pathspec arguments rather than a shell command so `$`, brackets,
  // and spaces stay part of the filename. Fixed-size batches stay below Windows'
  // command-line limit even when the candidate has hundreds of changed files.
  // --no-renames preserves the old per-path behavior: a renamed destination was
  // reviewed as a new file, not only for its rename hunks.
  for (const batch of chunkPathspecs(files)) {
    const common = ["diff", "--no-renames", "--diff-filter=ACMR", base];
    const pathArgs = ["--", ...batch.map((entry) => entry.pathspec)];
    const nameOutput = runGit([...common, "--name-only", "-z", ...pathArgs], cwd);
    const patch = runGit([...common, "--unified=0", ...pathArgs], cwd);
    const changedFiles = nameOutput.split("\0").filter(Boolean);
    const sections = parsePatchSections(patch);
    if (sections.length !== changedFiles.length) {
      throw new Error(
        `review-diff: batched diff mismatch (${sections.length} patch sections, ${changedFiles.length} paths)`,
      );
    }

    for (let i = 0; i < changedFiles.length; i += 1) {
      const file = changedFiles[i];
      if (!result.has(file)) {
        throw new Error(`review-diff: unexpected path in batched diff: ${file}`);
      }
      result.set(file, sections[i]);
    }
  }
  return result;
}

function chunkPathspecs(files) {
  const batches = [];
  let batch = [];
  let batchChars = 0;
  for (const file of files) {
    const pathspec = `:(literal)${file}`;
    const chars = pathspec.length + 4; // argument quoting margin on Windows
    if (batch.length > 0 && batchChars + chars > MAX_PATHSPEC_BATCH_CHARS) {
      batches.push(batch);
      batch = [];
      batchChars = 0;
    }
    batch.push({ file, pathspec });
    batchChars += chars;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

function parsePatchSections(patch) {
  const sections = [];
  let added = null;
  let lineNumber = 0;

  // Match the old per-file parser's split semantics exactly (including any CR
  // retained from Git output on a Windows-configured repository).
  for (const line of patch.split("\n")) {
    if (line.startsWith("diff --git ")) {
      if (added) sections.push(added);
      added = [];
      continue;
    }
    if (!added) continue;

    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      lineNumber = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+") && !line.startsWith("+++")) {
      added.push({ n: lineNumber++, text: line.slice(1) });
    } else if (!line.startsWith("-")) {
      lineNumber += 1;
    }
  }
  if (added) sections.push(added);
  return sections;
}

function defaultRunGit(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: MAX_DIFF_BYTES,
  });
}

module.exports = { collectAddedLines, parsePatchSections, chunkPathspecs };
