import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const versions = () => readFileSync(join(process.cwd(), "src/routes/admin.store.versions.tsx"), "utf8");

describe("Spec037 A03 irreversible catalog rollback stays disabled until guarded DB release", () => {
  it("keeps rollback explicitly release-locked regardless of a preview's safety booleans", () => {
    const src = versions();
    expect(src).toContain("const ROLLBACK_EXECUTION_APPROVED = false;");
    expect(src).toMatch(/const isSafeSnapshot = Boolean\(\s*ROLLBACK_EXECUTION_APPROVED\s*&&/);
    expect(src).toContain("!ROLLBACK_EXECUTION_APPROVED || !isSafeSnapshot");
    expect(src).toContain("if (!ROLLBACK_EXECUTION_APPROVED || !isSafeSnapshot) return;");
  });
  it("still offers read-only real server rollback and version diff previews", () => {
    const src = versions();
    expect(src).toContain('queryFn: () => previewRollback({ data: { version_id: rollbackTarget! } })');
    expect(src).toContain('queryFn: () => fetchDiff({ data: { version_id: versionId, compare_to: compareTo ?? null } })');
    expect(src).toContain("Preview rollback");
    expect(src).toContain("Rollback locked — preview only");
  });
});
