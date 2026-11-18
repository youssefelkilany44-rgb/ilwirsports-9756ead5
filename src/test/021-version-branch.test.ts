// 021 T058 / FR-036 — the version stamp resolves a branch on a DETACHED HEAD.
// The Lovable build has no git, and CI checkouts are often detached. The stamp
// must still name a real branch, never fail, and never silently write "HEAD".
// Runs against a disposable worktree; the live repo's version.json is never touched.
import { describe, expect, it, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = join(__dirname, "..", "..");
const cleanup: string[] = [];
// One detached checkout is sufficient: all test cases mutate only generated
// version metadata, never the Git branch or tracked runtime source. This avoids
// five costly full worktree copies on the Windows CI/dev machine.
let cachedDetachedDir: string | null = null;

function git(args: string[], cwd: string) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// Worktree removal is slow on this machine. The assertions are unchanged; only the cleanup
// budget is raised so a passing suite does not report a failed file.
afterAll(() => {
  for (const dir of cleanup) {
    try { git(["worktree", "remove", "--force", dir], REPO); } catch { /* already gone */ }
    rmSync(dir, { recursive: true, force: true });
  }
  try { git(["worktree", "prune"], REPO); } catch { /* none */ }
}, 120_000);

function detachedWorktree(): string {
  if (cachedDetachedDir) return cachedDetachedDir;
  const dir = join(mkdtempSync(join(tmpdir(), "version-branch-")), "wt");
  cleanup.push(dir);
  git(["worktree", "add", "--detach", dir, "HEAD"], REPO);
  cachedDetachedDir = dir;
  return dir;
}

function runStamp(cwd: string, env: Record<string, string> = {}) {
  execFileSync(process.execPath, [join(cwd, "scripts/bump-version.mjs")], {
    cwd,
    // Clear the CI variable by default so local runs are deterministic; a caller that
    // supplies GITHUB_REF_NAME explicitly must win, so the CI path is actually exercised.
    env: { ...process.env, BUMP_VERSION_OUT_ROOT: cwd, GITHUB_REF_NAME: "", ...env },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(readFileSync(join(cwd, "public/version.json"), "utf8")) as { branch: string; build: string };
}

describe("021 T058 version branch on a detached HEAD", () => {
  it("the worktree really is detached, so the test is meaningful", () => {
    const dir = detachedWorktree();
    expect(git(["rev-parse", "--abbrev-ref", "HEAD"], dir)).toBe("HEAD");
  });

  it("resolves a real branch name, not the literal HEAD", () => {
    const dir = detachedWorktree();
    const stamp = runStamp(dir);
    expect(stamp.branch).not.toBe("HEAD");
    expect(stamp.branch.length).toBeGreaterThan(0);
  });

  it("the resolved branch is one that actually contains the commit", () => {
    const dir = detachedWorktree();
    const stamp = runStamp(dir);
    const containing = git(["branch", "-a", "--contains", "HEAD"], dir);
    expect(containing).toContain(stamp.branch);
  });

  it("the build identity is the real commit SHA, not 'unknown'", () => {
    const dir = detachedWorktree();
    const stamp = runStamp(dir);
    expect(stamp.build).toBe(git(["rev-parse", "HEAD"], dir));
  });

  it("CI's GITHUB_REF_NAME, when set, takes precedence over git inference", () => {
    const dir = detachedWorktree();
    const stamp = runStamp(dir, { GITHUB_REF_NAME: "main" });
    expect(stamp.branch).toBe("main");
  });
});
