import { describe, it, expect } from "vitest";
// @ts-expect-error - mjs script module without types
import { checkMergedTreeOrphans, runMergedTreeGate } from "../../scripts/merge-all-lanes-gate.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("S-Z18: Merged-Tree Validation Gate", () => {
  it("passes on the current clean tree", () => {
    const result = runMergedTreeGate();
    expect(result.ok).toBe(true);
    expect(result.scannedFiles).toBeGreaterThan(100);
  });

  it("NEGATIVE CONTROL: re-introducing formatRelative orphan causes gate to fail", () => {
    // The fixture MUST NOT be written inside `src/`. The gate above scans `src/`,
    // so a fixture parked there is visible to any overlapping evaluation of the
    // clean-tree test — which made this file fail intermittently with a
    // misleading "current clean tree" assertion. Scan an isolated temp dir
    // instead; the negative control still exercises the identical code path.
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ilwir-gate-"));
    const tempTestFile = path.join(tempDir, "_tmp_orphan_fixture.tsx");
    try {
      fs.writeFileSync(
        tempTestFile,
        `// Test fixture simulating merged-tree regression
export function Component() {
  const label = formatRelative(new Date(), new Date());
  return <div>{label}</div>;
}
`,
        "utf8"
      );

      const check = checkMergedTreeOrphans(tempDir);
      expect(check.ok).toBe(false);
      expect(check.issues.some((i: any) => i.file.includes("_tmp_orphan_fixture"))).toBe(true);
      expect(check.issues[0].issue).toContain("formatRelative referenced without import");
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
