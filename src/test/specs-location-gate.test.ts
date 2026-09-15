import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Gate for Spec 001 T208, T209, T215:
 * - T208: Evidence and specs must live with the code they describe (web-app worktree),
 *         never in the Android root (D:\app\ilwirsports2\specs).
 * - T209: Every evidence artifact must name its authoring lane in the first line / header.
 * - T215: Verification artifacts must record commit SHA, provider, and model used.
 */

// Helper to find the parent Android root (contains build.gradle.kts / settings.gradle.kts)
export function findAndroidWorkspaceRoot(startDir: string = process.cwd()): string | null {
  let cur = path.resolve(startDir);
  for (let i = 0; i < 5; i++) {
    if (
      fs.existsSync(path.join(cur, "settings.gradle.kts")) ||
      fs.existsSync(path.join(cur, "build.gradle.kts"))
    ) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

export function checkSpecsLocation(androidRoot: string) {
  const forbiddenSpecsDir = path.join(androidRoot, "specs");
  if (fs.existsSync(forbiddenSpecsDir)) {
    const files = fs.readdirSync(forbiddenSpecsDir, { recursive: true }) as string[];
    const nonDirFiles = files.filter((f) => {
      try {
        return fs.statSync(path.join(forbiddenSpecsDir, f)).isFile();
      } catch {
        return false;
      }
    });
    if (nonDirFiles.length > 0) {
      return {
        ok: false,
        error: `Found ${nonDirFiles.length} file(s) under forbidden Android root specs directory: ${nonDirFiles.join(", ")}`,
        files: nonDirFiles,
      };
    }
  }
  return { ok: true, error: null, files: [] };
}

export function checkEvidenceArtifactHeaders(specsDir: string) {
  const issues: Array<{ file: string; issue: string }> = [];
  const LANE_RE = /(?:Agent\s*[1-4]|ILWIR-A[1-4]|A[1-4]\s*(?:verify|proof|customer|admin|experience|lane)|Round\s*\d+)/i;

  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile() && ent.name.endsWith(".md")) {
        const isEvidence =
          full.includes(path.sep + "evidence" + path.sep) ||
          ent.name.startsWith("verification-");
        if (isEvidence) {
          const content = fs.readFileSync(full, "utf8");
          const lines = content.split(/\r?\n/).slice(0, 10);
          const headerBlock = lines.join("\n");
          if (!LANE_RE.test(headerBlock)) {
            issues.push({
              file: path.relative(specsDir, full),
              issue: "Missing authoring lane declaration (Agent 1..4, ILWIR-A1..A4) in header",
            });
          }
        }
      }
    }
  }

  walk(specsDir);
  return {
    ok: issues.length === 0,
    issues,
  };
}

describe("Spec 001 T208 / T209 / T215: Specs & Evidence Location and Metadata Gate", () => {
  const androidRoot = findAndroidWorkspaceRoot();

  it("T208: proves no specs or evidence exist under Android root", () => {
    expect(androidRoot).toBeTruthy();
    const result = checkSpecsLocation(androidRoot!);
    expect(result.ok, result.error ?? "Android specs location must be empty").toBe(true);
    expect(result.files).toEqual([]);
  });

  it("T208 NEGATIVE CONTROL: a forbidden specs file fails loudly in an isolated Android fixture", () => {
    // Isolated fixture OUTSIDE the repo: creating a settings.gradle.kts inside the
    // worktree would let a concurrently running gate resolve the wrong root.
    const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "t208-fixture-"));
    const marker = path.join(fixtureRoot, "settings.gradle.kts");
    const forbiddenSpecsDir = path.join(fixtureRoot, "specs");
    const testProbe = path.join(forbiddenSpecsDir, "_probe_forbidden.tmp");
    try {
      fs.writeFileSync(marker, "// isolated test root", "utf8");
      expect(findAndroidWorkspaceRoot(fixtureRoot)).toBe(fixtureRoot);
      expect(checkSpecsLocation(fixtureRoot).ok).toBe(true);
      fs.mkdirSync(forbiddenSpecsDir);
      fs.writeFileSync(testProbe, "forbidden spec in android root", "utf8");
      const failureResult = checkSpecsLocation(fixtureRoot);
      expect(failureResult.ok).toBe(false);
      expect(failureResult.error).toContain("Found 1 file(s) under forbidden Android root specs");
      expect(failureResult.files).toEqual(["_probe_forbidden.tmp"]);
      fs.unlinkSync(testProbe);
      expect(checkSpecsLocation(fixtureRoot).ok).toBe(true);
    } finally {
      // recursive+force: rmdirSync throws under load when a handle is still open.
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });

  it("T209 & T215: verification-20260904.md declares lane, SHA, and fallback models", () => {
    const verificationFile = path.resolve("specs/001-connected-competition-platform/verification-20260904.md");
    expect(fs.existsSync(verificationFile)).toBe(true);
    const content = fs.readFileSync(verificationFile, "utf8");

    // Must name authoring lane (T209)
    expect(content).toMatch(/Authoring Lane:.*Agent\s*4/i);
    // Must record commit SHA (T215)
    expect(content).toMatch(/Commit SHA:.*de4e49dca/i);
    // Must record model & provider fallback chain (T215)
    expect(content).toMatch(/nemotron-3\.5-lightning:free/i);
    expect(content).toMatch(/muse-spark-1\.3-contributor-free/i);
    expect(content).toMatch(/deepseek-v4-pro-0813/i);
  });

  it("T209 NEGATIVE CONTROL: evidence file without authoring lane is rejected", () => {
    // Isolated fixture. The previous version wrote the uncredited file into the
    // REAL specs tree, so any gate walking specs/ concurrently saw an uncredited
    // evidence artifact and failed on ordering alone.
    const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "t209-fixture-"));
    const evidenceDir = path.join(fixtureRoot, "evidence");
    try {
      fs.mkdirSync(evidenceDir, { recursive: true });
      fs.writeFileSync(
        path.join(evidenceDir, "uncredited.md"),
        "# Some uncredited test\n\nNo lane information provided here.\nTarget: example.com",
        "utf8"
      );

      // Exercise the REAL scanner against the fixture — a stronger control than
      // re-testing the regex against the file's own contents.
      const result = checkEvidenceArtifactHeaders(fixtureRoot);
      expect(result.ok).toBe(false);
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].issue).toContain("Missing authoring lane");
    } finally {
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });
});
