// 021 T057 / FR-035 — the CI guard must notice a stripped marker. Each marker is
// stripped in a DISPOSABLE worktree (never the live tree) and the real
// scripts/review-diff.cjs must report it as a critical R10 finding and exit 1.
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = join(__dirname, "..", "..");
const TIMEOUT = 180_000;
const cleanup: string[] = [];

type Finding = { severity: string; file: string; rule: string; message: string };

function git(args: string[], cwd: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// Worktree removal is slow on this machine (~70 s for three trees). The assertions are
// unchanged; only the cleanup budget is raised so a passing suite does not report a failed file.
afterAll(() => {
  for (const dir of cleanup) {
    try { git(["worktree", "remove", "--force", dir], REPO); } catch { /* already gone */ }
    rmSync(dir, { recursive: true, force: true });
  }
  try { git(["worktree", "prune"], REPO); } catch { /* none */ }
}, 120_000);

function disposableWorktree(): string {
  const dir = join(mkdtempSync(join(tmpdir(), "ci-guard-")), "wt");
  cleanup.push(dir);
  git(["worktree", "add", "--detach", dir, "HEAD"], REPO);
  return dir;
}

/** Runs the real guard. It exits 1 on blocking findings; the JSON report is still on stdout. */
function runGuard(cwd: string): { exit: number; findings: Finding[] } {
  try {
    const out = execFileSync(process.execPath, ["scripts/review-diff.cjs", "--base", "HEAD", "--json"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { exit: 0, findings: JSON.parse(out).findings as Finding[] };
  } catch (e) {
    const err = e as { status?: number; stdout?: string };
    return { exit: err.status ?? -1, findings: JSON.parse(String(err.stdout ?? "{}")).findings as Finding[] };
  }
}

const MARKERS: Array<{ file: string; marker: string }> = [
  { file: "src/integrations/supabase/previewAuthStorage.ts", marker: "const revisions = new Map<string, number>()" },
  { file: "src/integrations/supabase/previewAuthStorage.ts", marker: "revision(key) !== startedAt" },
  { file: "src/lib/ssr-error-sanitizer.ts", marker: "if (response.status < 500) {" },
];

describe("021 T057 CI guard markers", () => {
  it("every guard marker is present in the live source (the guard has a real target)", () => {
    for (const { file, marker } of MARKERS) {
      expect(readFileSync(join(REPO, file), "utf8"), `${file}: ${marker}`).toContain(marker);
    }
  });

  it("baseline: the untouched committed tree passes the guard with no R10 finding", () => {
    const { exit, findings } = runGuard(disposableWorktree());
    expect(exit).toBe(0);
    expect(findings.filter((f) => f.rule === "R10-guard-stripped")).toEqual([]);
  }, TIMEOUT);

  for (const { file, marker } of MARKERS) {
    it(`stripping "${marker.slice(0, 40)}" from ${file} is reported critical and blocks (exit 1)`, () => {
      const dir = disposableWorktree();
      const target = join(dir, file);
      writeFileSync(target, readFileSync(target, "utf8").split(marker).join("/* stripped */"));
      const { exit, findings } = runGuard(dir);
      const hits = findings.filter((f) => f.rule === "R10-guard-stripped" && f.file === file);
      expect(exit).toBe(1);
      expect(hits.length).toBeGreaterThan(0);
      expect(hits.every((h) => h.severity === "critical")).toBe(true);
    }, TIMEOUT);
  }

  it("the pre-push guard mirrors both markers, so local and server gates agree", () => {
    const src = readFileSync(join(REPO, "scripts/pre-push-main-guard.cjs"), "utf8");
    expect(src).toContain('"if (response.status < 500) {"');
    expect(src).toContain('"revision(key) !== startedAt"');
  });
});
