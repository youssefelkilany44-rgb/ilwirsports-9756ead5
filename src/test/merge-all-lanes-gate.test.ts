import { describe, it, expect } from "vitest";
// @ts-expect-error - mjs script module without types
import { checkMergedTreeOrphans, runMergedTreeGate } from "../../scripts/merge-all-lanes-gate.mjs";
import fs from "node:fs";
import path from "node:path";

describe("S-Z18: Merged-Tree Validation Gate", () => {
  it("passes on the current clean tree", () => {
    const result = runMergedTreeGate();
    expect(result.ok).toBe(true);
    expect(result.scannedFiles).toBeGreaterThan(100);
  });

  it("NEGATIVE CONTROL: re-introducing formatRelative orphan causes gate to fail", () => {
    // Create temporary file with the orphan reference
    const tempTestFile = path.resolve("src/test/_tmp_orphan_fixture.tsx");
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

      const check = checkMergedTreeOrphans("src/test");
      expect(check.ok).toBe(false);
      expect(check.issues.some((i: any) => i.file.includes("_tmp_orphan_fixture"))).toBe(true);
      expect(check.issues[0].issue).toContain("formatRelative referenced without import");
    } finally {
      if (fs.existsSync(tempTestFile)) {
        fs.unlinkSync(tempTestFile);
      }
    }
  });
});
